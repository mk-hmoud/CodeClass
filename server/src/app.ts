import express, { NextFunction, Request, Response } from 'express';
import logger from './config/logger';
import ClassroomRoutes from './routes/ClassroomRoutes';
import ProblemRoutes from './routes/ProblemRoutes';
import CollectionRoutes from './routes/CollectionRoutes';
import AssetRoutes from './routes/AssetRoutes';
import LibraryRoutes from './routes/LibraryRoutes';
import SchemaLibraryRoutes from './routes/SchemaLibraryRoutes';
import GroupRoutes from './routes/GroupRoutes';
import AttendanceRoutes from './routes/AttendanceRoutes';
import AssignmentRoutes from './routes/AssignmentRoutes';
import QuizRoutes from './routes/QuizRoutes';
import LanguageRoutes from './routes/LanguageRoutes';
import AuthRoutes from './routes/AuthRoutes';
import HealthRoutes from './routes/HealthRoutes';
import AdminRoutes from './routes/AdminRoutes';
import JudgeRoutes from './routes/JudgeRoutes';
import SubmissionRoutes from './routes/SubmissionRoutes';
import ExportRoutes from './routes/ExportRoutes';
import cors from 'cors';
import { requestLog } from './middleware/RequestLog';

/** The Express app without any startup side effects, so tests can mount it. */
const app = express();
// The bundled nginx is the only way in (the server port is not published), so
// trust exactly one hop for the client address in req.ip.
app.set('trust proxy', 1);

app.use(requestLog);

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));

// Image assets are mounted BEFORE the global 100kb json parser: the upload route
// uses its own larger parser, and the GET streams bytes (no body parsing).
app.use('/api/assets', AssetRoutes);

// Room for code files, problem sets with test data and whole-course rosters.
app.use(express.json({ limit: '1mb' }));

app.use('/api/classrooms', ClassroomRoutes);

app.use('/api/assignments', AssignmentRoutes);

app.use('/api/quizzes', QuizRoutes);

app.use('/api/problems', ProblemRoutes);

app.use('/api/collections', CollectionRoutes);

app.use('/api/libraries', LibraryRoutes);

app.use('/api/schema-libraries', SchemaLibraryRoutes);

app.use('/api/groups', GroupRoutes);

app.use('/api/attendance', AttendanceRoutes);

app.use('/api/health', HealthRoutes);

app.use('/api/auth', AuthRoutes);

app.use('/api/admin', AdminRoutes);

app.use('/api/language', LanguageRoutes);

app.use('/api/judge', JudgeRoutes);

app.use('/api/submissions', SubmissionRoutes);

app.use('/api/export', ExportRoutes);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: 'Not found' });
});

// Everything a route throws or passes on ends here, always as JSON.
app.use((err: Error & { status?: number; type?: string }, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) logger.error({ fn: 'errorHandler', method: req.method, path: req.path, err }, 'Unhandled error');
  const message =
    err.type === 'entity.too.large' ? 'That is too large to send (the limit is 1 MB).'
    : err.type === 'entity.parse.failed' ? 'The request is not valid JSON.'
    : status === 500 ? 'Something went wrong. Please try again.'
    : 'The request could not be understood.';
  res.status(status).json({ success: false, message });
});

export default app;
