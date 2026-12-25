import logger from '../config/logger';

import { Request, Response } from "express";
import {
  createProblem,
  getProblemById,
  getProblemsByInstructor,
  updateProblem,
  deleteProblem,
  getProblemUses,
  ProblemChangeError,
} from "../models/ProblemModel";
import { ProblemCreationData } from "../types";
import {
  suggestTestCases,
  generateProblemDraft,
  generateProblemSet,
  isAiConfigured,
  AiNotConfiguredError,
} from "../services/ai/testCaseSuggester";


export const createProblemController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const functionName = "createProblemController";
  try {
    logger.debug(
      { fn: functionName },
      "Received request to create problem."
    );

    if (!req.user || !req.user.role_id) {
      res.status(401).json({
        success: false,
        message: "Unauthorized: Instructor not identified",
      });
      return;
    }

    const problemData: ProblemCreationData = {
      instructorId: req.user.role_id,
      title: req.body.title,
      description: req.body.description,
      prerequisites: req.body.prerequisites,
      learning_outcomes: req.body.learning_outcomes,
      tags: req.body.tags,
      testCases: req.body.testCases,
      outputType: req.body.outputType,
      runtime: req.body.runtime,
      buildCommand: req.body.buildCommand,
      entrypoint: req.body.entrypoint,
      files: req.body.files,
    };

    const result = await createProblem(problemData);
    logger.info(
      { fn: functionName, problemId: result.problemId },
      `Problem created with ID: ${result.problemId}`
    );
    
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    logger.error(
      { fn: functionName, error },
      `Error creating problem: ${error}`
    );
    res
      .status(500)
      .json({ success: false, message: "Failed to create problem" });
  }
};

export const getProblemByIdController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const functionName = "getProblemByIdController";
  try {
    const problemId = Number(req.params.problemId);
    logger.debug(
      { fn: functionName, problemId },
      `Received request to fetch problem ID: ${problemId}`
    );
    const problem = await getProblemById(problemId);
    if (!problem) {
      res.status(404).json({ success: false, message: "Problem not found" });
      return;
    }
    
    logger.debug(
      { fn: functionName, problemId },
      `Fetched problem ID: ${problemId}`
    );
    res.status(200).json({ success: true, data: problem });
  } catch (error) {
    logger.error(
      { fn: functionName, error },
      `Error fetching problem: ${error}`
    );
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch problem" });
  }
};

export const getProblemsController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const functionName = "getProblemsController";
  try {
    logger.debug(
      { fn: functionName },
      "Received request to fetch problems."
    );

    if (!req.user || !req.user.role_id) {
      res.status(401).json({
        success: false,
        message: "Unauthorized: Instructor not identified",
      });
      return;
    }
    const instructorId = req.user.role_id;
    const problems = await getProblemsByInstructor(instructorId);
    logger.debug(
      { fn: functionName, instructorId, count: problems.length },
      `Fetched ${problems.length} problems for instructor ID: ${instructorId}`
    );
    
    res.status(200).json({ success: true, data: problems });
  } catch (error) {
    
    logger.error(
      { fn: functionName, error },
      `Error fetching problems: ${error}`
    );
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch problems" });
  }
};

export const updateProblemController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const functionName = "updateProblemController";
  try {
    const problemId = Number(req.params.problemId);
    const problemData: ProblemCreationData = req.body;
    logger.debug(
      { fn: functionName, problemId },
      `Received request to update problem ID: ${problemId}`
    );
    const updatedProblem = await updateProblem(problemId, problemData);
    logger.debug(
      { fn: functionName, problemId },
      `Updated problem ID: ${problemId}`
    );
    res.status(200).json({ success: true, data: updatedProblem });
  } catch (error) {
    if (error instanceof ProblemChangeError) {
      res.status(400).json({ success: false, message: error.message });
      return;
    }
    logger.error(
      { fn: functionName, error },
      `Error updating problem: ${error}`
    );
    res
      .status(500)
      .json({ success: false, message: "Failed to update problem" });
  }
};

export const suggestTestCasesController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const functionName = "suggestTestCasesController";
  try {
    if (!req.user || !req.user.role_id) {
      res.status(401).json({
        success: false,
        message: "Unauthorized: Instructor not identified",
      });
      return;
    }

    const { title, description, outputType, count, existingInputs } =
      req.body;

    if (!title?.trim() || !description?.trim()) {
      res.status(400).json({
        success: false,
        message: "A problem title and description are required to suggest test cases.",
      });
      return;
    }

    logger.debug({ fn: functionName }, "Received request to suggest test cases.");

    const suggestions = await suggestTestCases({
      title,
      description,
      outputType,
      count,
      existingInputs: Array.isArray(existingInputs) ? existingInputs : undefined,
    });

    res.status(200).json({ success: true, data: suggestions });
  } catch (error) {
    if (error instanceof AiNotConfiguredError) {
      logger.warn({ fn: functionName }, "AI suggestions requested but not configured.");
      res.status(503).json({
        success: false,
        message:
          "AI suggestions aren't set up on this server yet. Add the provider key to enable them.",
      });
      return;
    }
    logger.error(
      { fn: functionName, error },
      `Error suggesting test cases: ${error}`
    );
    res.status(502).json({
      success: false,
      message: "The AI provider could not generate suggestions right now. Please try again.",
    });
  }
};

export const generateProblemController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const functionName = "generateProblemController";
  try {
    if (!req.user || !req.user.role_id) {
      res.status(401).json({ success: false, message: "Unauthorized: Instructor not identified" });
      return;
    }

    const { brief, outputType, kind, includeTestCases, testCaseCount } = req.body;
    if (!brief?.trim()) {
      res.status(400).json({
        success: false,
        message: "Describe the problem you want so the AI has something to work from.",
      });
      return;
    }

    logger.debug({ fn: functionName }, "Received request to draft a problem from a brief.");

    const draft = await generateProblemDraft({
      brief,
      outputType,
      kind: kind === "systems" ? "systems" : "standard",
      includeTestCases: includeTestCases === true,
      testCaseCount: typeof testCaseCount === "number" ? testCaseCount : undefined,
    });
    if (!draft) {
      res.status(502).json({
        success: false,
        message: "The AI didn't return a usable problem. Try again, or add detail to your description.",
      });
      return;
    }

    res.status(200).json({ success: true, data: draft });
  } catch (error) {
    if (error instanceof AiNotConfiguredError) {
      logger.warn({ fn: functionName }, "AI drafting requested but not configured.");
      res.status(503).json({
        success: false,
        message: "AI drafting isn't set up on this server yet. Add the provider key to enable it.",
      });
      return;
    }
    logger.error({ fn: functionName, error }, `Error drafting problem: ${error}`);
    res.status(502).json({
      success: false,
      message: "The AI provider could not draft a problem right now. Please try again.",
    });
  }
};

export const generateProblemSetController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const functionName = "generateProblemSetController";
  try {
    if (!req.user || !req.user.role_id) {
      res.status(401).json({ success: false, message: "Unauthorized: Instructor not identified" });
      return;
    }

    const { brief, count, kind, outputType } = req.body;
    if (!brief?.trim()) {
      res.status(400).json({
        success: false,
        message: "Describe the set of problems you want so the AI has something to work from.",
      });
      return;
    }

    logger.debug({ fn: functionName }, "Received request to draft a problem set from a brief.");

    const problems = await generateProblemSet({
      brief,
      count: typeof count === "number" ? count : undefined,
      kind: kind === "systems" ? "systems" : "standard",
      outputType,
    });
    if (problems.length === 0) {
      res.status(502).json({
        success: false,
        message: "The AI didn't return a usable set. Try again, or add detail to your description.",
      });
      return;
    }

    res.status(200).json({ success: true, data: { problems } });
  } catch (error) {
    if (error instanceof AiNotConfiguredError) {
      logger.warn({ fn: functionName }, "AI set drafting requested but not configured.");
      res.status(503).json({
        success: false,
        message: "AI drafting isn't set up on this server yet. Add the provider key to enable it.",
      });
      return;
    }
    logger.error({ fn: functionName, error }, `Error drafting problem set: ${error}`);
    res.status(502).json({
      success: false,
      message: "The AI provider could not draft a set right now. Please try again.",
    });
  }
};

/** Lightweight capability probe so the client can show/hide the AI button. */
export const aiStatusController = async (
  _req: Request,
  res: Response
): Promise<void> => {
  res.status(200).json({ success: true, data: { enabled: isAiConfigured() } });
};

export const deleteProblemController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const functionName = "deleteProblemController";
  try {
    const problemId = Number(req.params.problemId);
    logger.debug(
      { fn: functionName, problemId },
      `Received request to delete problem ID: ${problemId}`
    );
    // Deleting it would take the students' submissions for it along.
    const uses = await getProblemUses(problemId);
    if (uses.length > 0) {
      const shown = uses.slice(0, 3).map((t) => `"${t}"`).join(", ") + (uses.length > 3 ? ` and ${uses.length - 3} more` : "");
      res.status(409).json({
        success: false,
        message: `This problem is used in ${shown}. Delete those first; that also deletes the submissions made there.`,
      });
      return;
    }
    await deleteProblem(problemId);
    logger.info(
      { fn: functionName, problemId },
      `Deleted problem ID: ${problemId}`
    );
    
    res
      .status(200)
      .json({ success: true, message: "Problem deleted successfully" });
  } catch (error) {
    logger.error(
      { fn: functionName, error },
      `Error deleting problem: ${error}`
    );
    res
      .status(500)
      .json({ success: false, message: "Failed to delete problem" });
  }
};
