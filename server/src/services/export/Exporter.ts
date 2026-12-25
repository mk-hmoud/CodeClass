import { Request, Response } from 'express';
import pool from '../../config/db';
import { format } from '@fast-csv/format';
import { XMLBuilder } from 'fast-xml-parser';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import PDFKit from 'pdfkit';
import logger from '../../config/logger';

const SUPPORTED_FORMATS = ['csv', 'json', 'xml', 'zip', 'excel', 'pdf'];

const handleExport = async (req: Request, res: Response, format: string): Promise<void> => {
  if (!SUPPORTED_FORMATS.includes(format.toLowerCase())) {
    res.status(400).json({ error: 'Unsupported export format' });
    return;
  }

  const fn = `handle${format.toUpperCase()}Export`;

  try {
    const { assignmentId } = req.params;
    const { includeFields } = req.body || {};

    if (!assignmentId) {
      throw new Error('Missing assignment ID');
    }

    logger.debug(
      { fn, assignmentId, includeFields: includeFields ?? 'all' },
      "Processing export request"
    );

    const assignmentRes = await pool.query(
      'SELECT title FROM assignments WHERE assignment_id = $1',
      [assignmentId]
    );

    if (assignmentRes.rowCount === 0) {
      throw new Error('Assignment not found');
    }

    const assignmentTitle = assignmentRes.rows[0].title || 'assignment';
    const safeTitle = assignmentTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase();

    const submissionsRes = await pool.query(`
      SELECT 
        s.submission_id AS "submissionId",
        s.student_id,
        s.code,
        p.title AS problem,
        l.name as language,
        s.submitted_at,
        s.final_score as score,
        s.feedback,
        -- Falls back to the email, not u.username: that column does not exist
        -- on users (it was never in the schema), so this COALESCE made every
        -- export of every format fail at parse time with 42703.
        COALESCE(
            NULLIF(
                CONCAT_WS(' ', u.first_name, u.last_name),
                ''
            ),
            u.email
            ) AS name,
        u.email
      FROM current_submissions s
      JOIN students st ON s.student_id = st.student_id
      JOIN users u ON st.user_id = u.user_id
      JOIN languages l ON s.language_id = l.language_id
      LEFT JOIN problems p ON p.problem_id = s.problem_id
      WHERE s.assignment_id = $1
      ORDER BY name, u.email, s.problem_id
    `, [assignmentId]);

    logger.debug(
      { fn, assignmentId, count: submissionsRes.rowCount },
      "Fetched submissions for export"
    );

    const filteredData = submissionsRes.rows.map(row => {
      const result: Record<string, any> = {};
      
      if (Array.isArray(includeFields) && includeFields.length > 0) {
        // Without the problem, the rows of a multi-problem assignment look alike.
        [...new Set(['problem', ...includeFields])].forEach(field => {
          const fieldMapping: Record<string, string> = {
            'studentId': 'student_id',
            'name': 'name',
            'email': 'email',
            'score': 'score',
            'feedback': 'feedback',
            'timestamp': 'submitted_at',
          };
          
          const mappedField = fieldMapping[field] || field;
          if (mappedField in row) {
            result[field] = row[mappedField]; 
          }
        });
      } else {
        Object.entries(row).forEach(([key, value]) => {
          const reverseMapping: Record<string, string> = {
            'student_id': 'studentId',
            'submitted_at': 'timestamp',
            'score': 'score',
            'feedback': 'feedback',
          };
          
          const outputKey = reverseMapping[key] || key;
          result[outputKey] = value;
        });
      }
      
      return result;
    });

    let fileData: string | Buffer;
    switch(format.toLowerCase()) {
      case 'csv':
        fileData = await generateCSV(filteredData);
        break;
      case 'json':
        fileData = generateJSON(filteredData);
        break;
      case 'xml':
        fileData = generateXML(filteredData);
        break;
      case 'zip':
        fileData = await generateZIP(submissionsRes.rows);
        break;
      case 'excel':
        fileData = await generateExcel(filteredData, assignmentTitle);
        break;
      case 'pdf':
        fileData = await generatePDF(filteredData, assignmentTitle);
        break;
      default:
        throw new Error('Unsupported format');
    }

    const filename = `${safeTitle}_export.${format === 'excel' ? 'xlsx' : format.toLowerCase()}`;
    
    res.set({
      'Content-Type': getContentType(format),
      'Content-Disposition': `attachment; filename="${filename}"`
    }).send(fileData);

    logger.debug({ fn, assignmentId, filename }, "Export completed successfully");

  } catch (error) {
    // `error` alone serialises a pg error without its message, leaving only a
    // code and a character offset in the log -- which is not enough to find
    // the bad column. Log the message explicitly.
    const message = error instanceof Error ? error.message : String(error);
    logger.error(
      { fn, assignmentId: req.params.assignmentId, error, errorMessage: message },
      `Export failed: ${message}`
    );
    // The raw pg error leaks table and column internals to the client; the log
    // above keeps the detail where it belongs.
    res.status(500).json({ success: false, message: 'Failed to export assignment data' });
  }
};

export const exportCSVHandler = (req: Request, res: Response): Promise<void> => 
  handleExport(req, res, 'csv');

export const exportJSONHandler = (req: Request, res: Response): Promise<void> => 
  handleExport(req, res, 'json');

export const exportXMLHandler = (req: Request, res: Response): Promise<void> => 
  handleExport(req, res, 'xml');

export const exportZIPHandler = (req: Request, res: Response): Promise<void> => 
  handleExport(req, res, 'zip');

export const exportExcelHandler = (req: Request, res: Response): Promise<void> => 
  handleExport(req, res, 'excel');

export const exportPDFHandler = (req: Request, res: Response): Promise<void> => 
  handleExport(req, res, 'pdf');

/** Spreadsheets run text starting with these characters as a formula; a leading
 *  quote makes them show it as text. Numbers are left alone. */
export const csvSafe = (value: unknown): unknown =>
  typeof value === 'string' && /^[=+\-@\t\r]/.test(value) && Number.isNaN(Number(value)) ? `'${value}` : value;

const generateCSV = async (data: any[]): Promise<string> => {
  const fn = "generateCSV";
  logger.debug({ fn, rows: data.length }, "Starting CSV generation");
  if (data.length > 0) {
    logger.debug({ fn, sample: data[0] }, "CSV data sample (first row)");
  }
  
  return new Promise((resolve) => {
    const csvStream = format({ headers: true });
    let csvData = '';
    
    csvStream.on('data', chunk => csvData += chunk);
    csvStream.on('end', () => {
      logger.debug({ fn }, "CSV generation completed");
      resolve(csvData);
    });
    
    data.forEach(row => csvStream.write(
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, csvSafe(value)]))
    ));
    csvStream.end();
  });
};

const generateJSON = (data: any[]): string => {
  const fn = "generateJSON";
  logger.debug({ fn, rows: data.length }, "Generating JSON export");
  return JSON.stringify(data, null, 2);
};

const generateXML = (data: any[]): string => {
  const fn = "generateXML";
  logger.debug({ fn, rows: data.length }, "Generating XML export");
  const builder = new XMLBuilder({
    arrayNodeName: "Submission",
    format: true
  });
  return builder.build({ Submissions: { Submission: data } });
};

/** A file name that keeps letters of every alphabet and drops the rest. */
const safeName = (value: string): string =>
  value.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '_').replace(/^[._]+|_+$/g, '').slice(0, 80) || 'untitled';

interface ZipRow {
  submissionId: number;
  problem: string | null;
  name: string;
  email: string;
  language: string;
  code: string | null;
}

/** One file per submission, in a folder per problem when there are several. The
 *  student number (the part of the email before the @) tells namesakes apart. A
 *  systems submission is a folder with the student's own files. */
const generateZIP = async (rows: ZipRow[]): Promise<Buffer> => {
  const zip = new JSZip();
  const filesRes = await pool.query(
    `SELECT submission_id, path, content FROM submission_files WHERE submission_id = ANY($1::int[])`,
    [rows.map((r) => r.submissionId)]
  );
  const filesOf = new Map<number, { path: string; content: string }[]>();
  for (const f of filesRes.rows) {
    filesOf.set(f.submission_id, [...(filesOf.get(f.submission_id) ?? []), f]);
  }

  const severalProblems = new Set(rows.map((r) => r.problem)).size > 1;
  const taken = new Set<string>();
  for (const row of rows) {
    const student = `${safeName(row.name)}_${safeName(row.email.split('@')[0])}`;
    const folder = severalProblems ? `submissions/${safeName(row.problem ?? 'untitled')}` : 'submissions';
    let base = `${folder}/${student}`;
    // Two problems can share a title; never let one file replace another.
    if (taken.has(base)) base += `_${row.submissionId}`;
    taken.add(base);

    const files = filesOf.get(row.submissionId);
    if (files) {
      for (const f of files) zip.file(`${base}/${f.path}`, f.content);
    } else {
      zip.file(`${base}.${getFileExtension(row.language)}`, row.code ?? '');
    }
  }
  return zip.generateAsync({ type: 'nodebuffer' });
};

/** Excel refuses these characters in a sheet name, and more than 31 letters. */
export const sheetName = (title: string): string =>
  title.replace(/[*?:\\/[\]]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Submissions';

const EXCEL_MAX_CELL = 32767;

//excel and pdf generation are completely taken from stackoverflow and integrated with ai.
//i dont know how it works.

const generateExcel = async (
  data: any[],
  assignmentTitle: string
): Promise<Buffer> => {
  const fn = "generateExcel";
  logger.debug({ fn, rows: data.length }, "Starting Excel generation");

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetName(assignmentTitle));

  if (data.length > 0) {
    worksheet.columns = Object.keys(data[0]).map((key) => ({
      header: key,
      key,
    }));
    worksheet.addRows(data.map((row) => Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, EXCEL_MAX_CELL) : value])
    )));

    worksheet.columns.forEach((column) => {
      let maxLength = column.header?.toString().length ?? 10;
      column.eachCell?.({ includeEmpty: true }, (cell) => {
        const len = cell.value?.toString().length ?? 10;
        if (len > maxLength) maxLength = len;
      });
      column.width = Math.min(maxLength + 2, 60);
    });
  }

  logger.debug({ fn, rows: data.length }, "Excel workbook created");

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
};

const generatePDF = async (data: any[], assignmentTitle: string): Promise<Buffer> => {
  const fn = "generatePDF";
  logger.debug({ fn, rows: data.length }, "Starting PDF generation");
  
  return new Promise((resolve) => {
    const chunks: any[] = [];
    const doc = new PDFKit({ 
      margin: 40,
      size: 'A4',
      layout: 'landscape' 
    });
    
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => {
      const result = Buffer.concat(chunks);
      logger.debug({ fn }, "PDF generation completed");
      resolve(result);
    });
    
    doc.fontSize(20)
       .fillColor('#333333')
       .text(`Assignment: ${assignmentTitle}`, { align: 'center' });
    doc.moveDown(1.5);
    
    if (data.length === 0) {
      doc.fontSize(12).text('No submissions found', { align: 'center' });
    } else {
      data.forEach((row, index) => {
        if (index > 0 && doc.y > doc.page.height - 150) {
          doc.addPage();
        }
        
        if (index > 0) {
          doc.moveTo(40, doc.y)
             .lineTo(doc.page.width - 40, doc.y)
             .stroke('#cccccc');
          doc.moveDown(0.5);
        }
        
        doc.fontSize(14)
           .fillColor('#444444')
           .text(`Submission ${index + 1}: ${row.name || 'Unknown Student'}`, { underline: true });
        doc.moveDown(0.5);
        
        Object.entries(row).forEach(([key, value]) => {
          if (key === 'name') return;
          
          const displayValue = formatValueForPDF(key, value);
          
          doc.fontSize(10)
             .fillColor('#000000')
             .text(`${formatLabel(key)}: `, { 
               continued: true,
               width: 120
             })
             .fillColor('#555555')
             .text(`${displayValue}`, { 
               width: doc.page.width - 180,
               align: 'left'  
             });
          
          if (key === 'code') {
            doc.moveDown(0.5);
          }
        });
        
        doc.moveDown(1);
      });
    }
    
    doc.end();
  });
};


 const formatValueForPDF = (key: string, value: any): string => {
  if (value === null || value === undefined) {
    return 'N/A';
  }
  
  switch (key) {
    case 'code':
      const codeStr = String(value);
      return codeStr.length > 300 
        ? codeStr.substring(0, 300) + '...' 
        : codeStr;
      
    case 'score':
      return typeof value === 'number' 
        ? value.toFixed(2) 
        : String(value);
      
    case 'timestamp':
    case 'submitted_at':
      try {
        const date = new Date(value);
        return date.toLocaleString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });
      } catch (e) {
        return String(value);
      }
      
    default:
      return String(value);
  }
};

 const formatLabel = (key: string): string => {
  const labelMap: Record<string, string> = {
    submission_id: 'Submission ID',
    student_id: 'Student ID',
    studentId: 'Student ID',
    code: 'Code',
    language: 'Language',
    submitted_at: 'Submitted At',
    timestamp: 'Submitted At',
    score: 'Score',
    feedback: 'Feedback',
    name: 'Student Name',
    email: 'Email'
  };
  
  return labelMap[key] || key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');
};

const getContentType = (format: string): string => {
  const types: Record<string, string> = {
    csv: 'text/csv',
    json: 'application/json',
    xml: 'application/xml',
    zip: 'application/zip',
    excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pdf: 'application/pdf'
  };
  return types[format.toLowerCase()] || 'text/plain';
};

const getFileExtension = (language: string): string => {
  const extensions: Record<string, string> = {
    'python': 'py',
    'javascript': 'js',
    'typescript': 'ts',
    'c': 'c',
    'cpp': 'cpp',
    'sql': 'sql',
  };
  return extensions[language.toLowerCase()] || 'txt';
};