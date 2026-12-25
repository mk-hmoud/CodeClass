import { describe, it, expect, beforeAll } from 'vitest';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import pool from '../../src/config/db';
import { createFullClass } from '../helpers/fixtures';
import { tokenFor, useApi } from '../helpers/api';

const api = useApi();
let fx: Awaited<ReturnType<typeof createFullClass>>;
let email: string;
beforeAll(async () => {
  fx = await createFullClass();
  await pool.query(`UPDATE users SET first_name = 'Ömer', last_name = 'Çelik' WHERE user_id = $1`, [fx.student.userId]);
  await pool.query(`UPDATE assignments SET title = 'Lab: 1' WHERE assignment_id = $1`, [fx.assignmentId]);
  email = (await pool.query('SELECT email FROM users WHERE user_id = $1', [fx.student.userId])).rows[0].email;
});

const get = async (format: string, body: object = {}) => {
  const res = await api('POST', `/api/export/${fx.assignmentId}/${format}`, tokenFor('instructor', fx.instructor), body);
  expect(res.status).toBe(200);
  return res;
};

describe('exports', () => {
  it('JSON has every field, or only the chosen ones and the problem', async () => {
    const [row] = (await get('json')).body;
    expect(row).toMatchObject({ studentId: fx.student.roleId, name: 'Ömer Çelik', email, score: '7.50', feedback: '=1+1', problem: 'P', language: 'python', code: 'print(1)' });
    expect((await get('json', { includeFields: ['name', 'score'] })).body).toEqual([{ problem: 'P', name: 'Ömer Çelik', score: '7.50' }]);
  });

  it('CSV and XML hold the same row, and CSV disarms formulas', async () => {
    const fields = { includeFields: ['name', 'score', 'feedback'] };
    const csv = await get('csv', fields);
    expect(csv.type).toContain('text/csv');
    expect(csv.bytes.toString()).toBe(`problem,name,score,feedback\nP,Ömer Çelik,7.50,'=1+1`);
    const xml = (await get('xml', fields)).bytes.toString();
    expect(xml).toContain('<name>Ömer Çelik</name>');
    expect(xml).toContain('<score>7.50</score>');
  });

  it('Excel opens, with the assignment as the sheet name', async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await get('excel', { includeFields: ['name', 'score'] })).bytes as any);
    const sheet = book.worksheets[0];
    expect(sheet.name).toBe('Lab  1');
    expect(sheet.getRow(1).values).toEqual([undefined, 'problem', 'name', 'score']);
    expect(sheet.getRow(2).getCell(2).value).toBe('Ömer Çelik');
  });

  it('ZIP has one readable file per submission', async () => {
    const zip = await JSZip.loadAsync((await get('zip')).bytes);
    const files = Object.values(zip.files).filter((f) => !f.dir);
    expect(files.map((f) => f.name)).toEqual([`submissions/Ömer_Çelik_${email.split('@')[0]}.py`]);
    expect(await files[0].async('string')).toBe('print(1)');
  });

  it('PDF is a PDF, also when there is nothing to show', async () => {
    expect((await get('pdf')).bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const empty = await createFullClass();
    await pool.query('DELETE FROM submissions WHERE assignment_id = $1', [empty.assignmentId]);
    const res = await api('POST', `/api/export/${empty.assignmentId}/pdf`, tokenFor('instructor', empty.instructor), {});
    expect(res.bytes.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
