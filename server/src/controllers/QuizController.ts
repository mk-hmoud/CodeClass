import { assertOwner, parseId } from '../middleware/OwnershipMiddleware';
import { getClassroomInstructorId } from '../models/GroupModel';
import { isStudentInClassroom } from '../models/ClassroomModel';
import { instructorOwnsProblems } from '../models/ProblemModel';
import { createQuiz, deleteQuiz, getQuizById, getQuizzesByClassroom, togglePublish, updateQuiz } from '../models/QuizModel';
import { QuizCreationData, QuizUpdateData } from '../types';
import { badRequest, notFound } from '../utils/errors';
import { handler } from '../utils/handler';

export const createQuizController = handler('Failed to create quiz.', async (req, res) => {
  const instructorId = req.user!.role_id;
  const quiz: QuizCreationData = req.body;
  if (!quiz.title || !quiz.classroomId || !quiz.problems?.length) {
    throw badRequest('title, classroomId, and at least one problem are required.');
  }
  await assertOwner(req, 'classroom', quiz.classroomId);
  if (!(await instructorOwnsProblems(instructorId, quiz.problems.map((p) => p.problemId)))) throw notFound('Problem not found');
  res.status(201).json({ success: true, data: await createQuiz(quiz, instructorId) });
});

export const getQuizzesByClassroomController = handler('Failed to fetch quizzes.', async (req, res) => {
  const classroomId = parseId(req.params.classroomId, 'classroom');
  const user = req.user!;
  const manages = user.role === 'admin' ||
    (user.role === 'instructor' && (await getClassroomInstructorId(classroomId)) === user.role_id);
  if (!manages && !(user.role === 'student' && (await isStudentInClassroom(classroomId, user.role_id)))) {
    throw notFound('Classroom not found');
  }
  // Students only learn about a quiz once it is published.
  const quizzes = (await getQuizzesByClassroom(classroomId)).filter((q) => manages || q.isPublished);
  res.json({ success: true, data: quizzes });
});

/** The full quiz, questions included, is for the people running it. Students
 *  get the questions by starting a session. */
export const getQuizByIdController = handler('Failed to fetch quiz.', async (req, res) => {
  res.json({ success: true, data: await getQuizById(Number(req.params.quizId)) });
});

export const updateQuizController = handler('Failed to update quiz.', async (req, res) => {
  const data: QuizUpdateData = req.body;
  if (data.problems && !(await instructorOwnsProblems(req.user!.role_id, data.problems.map((p) => p.problemId)))) {
    throw notFound('Problem not found');
  }
  await updateQuiz(Number(req.params.quizId), data);
  res.json({ success: true, message: 'Quiz updated.' });
});

export const togglePublishController = handler('Failed to toggle publish.', async (req, res) => {
  res.json({ success: true, data: await togglePublish(Number(req.params.quizId)) });
});

export const deleteQuizController = handler('Failed to delete quiz.', async (req, res) => {
  await deleteQuiz(Number(req.params.quizId));
  res.json({ success: true, message: 'Quiz deleted.' });
});
