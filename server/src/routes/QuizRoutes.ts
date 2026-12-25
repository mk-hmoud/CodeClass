import { Router } from 'express';
import {
  createQuizController,
  deleteQuizController,
  getQuizByIdController,
  getQuizzesByClassroomController,
  togglePublishController,
  updateQuizController,
} from '../controllers/QuizController';
import {
  getMySessionController,
  getQuizResultsController,
  getQuizSubmitStatusController,
  getSessionController,
  getSessionResultsController,
  startSessionController,
  submitProblemController,
  submitSessionController,
} from '../controllers/QuizSessionController';
import { asInstructor, asStudent, authMiddleware } from '../middleware/AuthMiddleware';
import { requireQuizOwner } from '../middleware/OwnershipMiddleware';
import { rateLimit, REQUEST_LIMITS } from '../middleware/RateLimit';

const router = Router();

// ── Instructor: quiz CRUD ─────────────────────────────────────────────────────
router.post('/', asInstructor, createQuizController);
router.get('/classroom/:classroomId', authMiddleware, getQuizzesByClassroomController);
router.put('/:quizId', asInstructor, requireQuizOwner, updateQuizController);
router.patch('/:quizId/publish', asInstructor, requireQuizOwner, togglePublishController);
router.delete('/:quizId', asInstructor, requireQuizOwner, deleteQuizController);

// ── Instructor: quiz results ──────────────────────────────────────────────────
router.get('/:quizId/results', asInstructor, requireQuizOwner, getQuizResultsController);

// ── Student: session lifecycle ────────────────────────────────────────────────
router.get('/:quizId/my-session', asStudent, getMySessionController);
router.post('/:quizId/sessions', asStudent, startSessionController);

// ── Submission status (student polls their own job) ───────────────────────────
router.get('/submissions/:submissionId/status', authMiddleware, getQuizSubmitStatusController);

// ── Session-scoped routes ─────────────────────────────────────────────────────
router.get('/sessions/:sessionId', asStudent, getSessionController);
router.post('/sessions/:sessionId/submit', asStudent, submitSessionController);
router.post(
  '/sessions/:sessionId/problems/:quizProblemId/submit',
  asStudent,
  rateLimit('quiz-submit', REQUEST_LIMITS.quizSubmit),
  submitProblemController
);
router.get('/sessions/:sessionId/results', authMiddleware, getSessionResultsController);

// ── Quiz detail (instructor + student) ───────────────────────────────────────
router.get('/:quizId', authMiddleware, requireQuizOwner, getQuizByIdController);

export default router;
