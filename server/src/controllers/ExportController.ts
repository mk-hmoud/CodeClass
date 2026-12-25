import { exportOptions } from '../schemas/assignment';
import { EXPORT_FORMATS } from '../services/export/formats';
import { exportRows, getSubmissionsToExport } from '../services/export/rows';
import { handler } from '../utils/handler';
import { bodyOf } from '../utils/input';

export const exportController = (formatName: keyof typeof EXPORT_FORMATS) =>
  handler('Failed to export assignment data', async (req, res) => {
    const { contentType, extension, generate } = EXPORT_FORMATS[formatName];
    const { title, submissions } = await getSubmissionsToExport(Number(req.params.assignmentId));
    const file = await generate(exportRows(submissions, bodyOf(req, exportOptions).includeFields), title, submissions);
    const filename = `${title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_export.${extension}`;
    res.set({ 'Content-Type': contentType, 'Content-Disposition': `attachment; filename="${filename}"` }).send(file);
  });
