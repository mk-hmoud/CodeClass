// Turns an assignment's submissions into the files an instructor can download.
import { writeToString } from '@fast-csv/format';
import ExcelJS from 'exceljs';
import { XMLBuilder } from 'fast-xml-parser';
import JSZip from 'jszip';
import PDFKit from 'pdfkit';
import pool from '../../config/db';
import { ExportRow, Submission } from './rows';

/** Spreadsheets run text starting with these characters as a formula; a leading
 *  quote makes them show it as text. Numbers are left alone. */
export const csvSafe = (value: unknown): unknown =>
  typeof value === 'string' && /^[=+\-@\t\r]/.test(value) && Number.isNaN(Number(value)) ? `'${value}` : value;

const generateCSV = (data: ExportRow[]): Promise<string> =>
  writeToString(
    data.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, csvSafe(value)]))),
    { headers: true }
  );

const generateJSON = (data: ExportRow[]): string => JSON.stringify(data, null, 2);

const generateXML = (data: ExportRow[]): string =>
  new XMLBuilder({ arrayNodeName: 'Submission', format: true }).build({ Submissions: { Submission: data } });

/** A file name that keeps letters of every alphabet and drops the rest. */
const safeName = (value: string): string =>
  value.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '_').replace(/^[._]+|_+$/g, '').slice(0, 80) || 'untitled';

/** One file per submission, in a folder per problem when there are several. The
 *  student number (the part of the email before the @) tells namesakes apart. A
 *  systems submission is a folder with the student's own files. */
const generateZIP = async (rows: Submission[]): Promise<Buffer> => {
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

const generateExcel = async (
  data: ExportRow[],
  assignmentTitle: string
): Promise<Buffer> => {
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

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
};

const generatePDF = (data: ExportRow[], assignmentTitle: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const doc = new PDFKit({
      margin: 40,
      size: 'A4',
      layout: 'landscape'
    });

    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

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

const formatValueForPDF = (key: string, value: unknown): string => {
  if (value === null || value === undefined) return 'N/A';
  if (key === 'code') {
    const code = String(value);
    return code.length > 300 ? `${code.substring(0, 300)}...` : code;
  }
  if (key === 'timestamp') {
    return new Date(value as Date).toLocaleString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }
  return String(value);
};

const LABELS: Record<string, string> = { studentId: 'Student ID', timestamp: 'Submitted At', name: 'Student Name' };
const formatLabel = (key: string): string => LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);

const EXTENSIONS: Record<string, string> = { python: 'py', javascript: 'js', typescript: 'ts', c: 'c', cpp: 'cpp', sql: 'sql' };
const getFileExtension = (language: string): string => EXTENSIONS[language.toLowerCase()] ?? 'txt';

interface ExportFormat {
  contentType: string;
  extension: string;
  /** `rows` hold the chosen fields; `submissions` everything, for the ZIP. */
  generate: (rows: ExportRow[], title: string, submissions: Submission[]) => string | Buffer | Promise<string | Buffer>;
}

export const EXPORT_FORMATS: Record<string, ExportFormat> = {
  csv: { contentType: 'text/csv', extension: 'csv', generate: (rows) => generateCSV(rows) },
  json: { contentType: 'application/json', extension: 'json', generate: (rows) => generateJSON(rows) },
  xml: { contentType: 'application/xml', extension: 'xml', generate: (rows) => generateXML(rows) },
  zip: { contentType: 'application/zip', extension: 'zip', generate: (_rows, _title, submissions) => generateZIP(submissions) },
  excel: {
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: 'xlsx',
    generate: (rows, title) => generateExcel(rows, title),
  },
  pdf: { contentType: 'application/pdf', extension: 'pdf', generate: (rows, title) => generatePDF(rows, title) },
};
