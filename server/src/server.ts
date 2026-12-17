import 'dotenv/config';
import express from 'express';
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
import AdminRoutes from './routes/AdminRoutes';
import JudgeRoutes from './routes/JudgeRoutes';
import SubmissionRoutes from './routes/SubmissionRoutes';
import ExportRoutes from './routes/ExportRoutes';
import cors from 'cors';
import { AssignmentStatisticsService } from './services/statistics/AssignmentAnlaysis/AssignmentStatistics';
import { ClassroomStatisticsService } from './services/statistics/ClassroomAnalysis/calculator';
import { startFinalizer } from './services/grading/Finalizer';

import logger from './config/logger';
import { getJwtSecret } from './config/jwt';
import pool from './config/db';
import { runMigrations } from './config/migrate';

// Fail at boot, not at the first login, when the token secret is missing.
try {
  getJwtSecret();
} catch (err) {
  logger.fatal({ fn: 'startup' }, (err as Error).message);
  process.exit(1);
}

const app = express();
const port = process.env.PORT || 5000;

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));

// Image assets are mounted BEFORE the global 100kb json parser: the upload route
// uses its own larger parser, and the GET streams bytes (no body parsing).
app.use('/api/assets', AssetRoutes);

app.use(express.json());

app.use('/api/classrooms', ClassroomRoutes);

app.use('/api/assignments', AssignmentRoutes);

app.use('/api/quizzes', QuizRoutes);

app.use('/api/problems', ProblemRoutes);

app.use('/api/collections', CollectionRoutes);

app.use('/api/libraries', LibraryRoutes);

app.use('/api/schema-libraries', SchemaLibraryRoutes);

app.use('/api/groups', GroupRoutes);

app.use('/api/attendance', AttendanceRoutes);

app.use('/api/auth', AuthRoutes);

app.use('/api/admin', AdminRoutes);

app.use('/api/language', LanguageRoutes);

app.use('/api/judge', JudgeRoutes);

app.use('/api/submissions', SubmissionRoutes);

app.use('/api/export', ExportRoutes);

// Bring the schema up to date before taking any traffic.
runMigrations(pool)
  .then(() => {
    app.listen(port, () => {
      logger.info(`Server running at http://localhost:${port}!`);
    });
    AssignmentStatisticsService.getInstance();
    ClassroomStatisticsService.getInstance();
    startFinalizer();
  })
  .catch((err) => {
    logger.fatal({ fn: 'startup', error: (err as Error).message }, `Database migration failed, not starting: ${(err as Error).message}`);
    process.exit(1);
  });
