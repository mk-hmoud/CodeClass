import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { zodResolver } from "@hookform/resolvers/zod";
import { Save, Sparkles } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import BackButton from "@/components/BackButton";
import AiDraftDialog from "@/components/instructor/problem/AiDraftDialog";
import TestCasesEditor from "@/components/instructor/problem/TestCasesEditor";
import MarkdownEditor from "@/components/MarkdownEditor";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAiEnabled } from "@/hooks/queries";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { apiErrorMessage } from "@/lib/apiError";
import { appendRows, newRow, toTestCase } from "@/lib/testCaseRows";
import { createProblem, GeneratedProblemDraft, NewProblem } from "@/services/ProblemService";
import SystemsAuthoring, { SystemsAuthoringHandle } from "./SystemsAuthoring";
import { usePageTitle } from "@/hooks/usePageTitle";

const formSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().min(1, "Description is required"),
  prerequisites: z.string(),
  learning_outcomes: z.string(),
  tags: z.string(),
  kind: z.enum(["text", "image", "sql"]),
});

type FormValues = z.infer<typeof formSchema>;

const ProblemCreation = () => {
  usePageTitle("New problem");
  const navigate = useNavigate();
  const aiEnabled = useAiEnabled();
  const [isSystems, setIsSystems] = useState(false);
  const systemsRef = useRef<SystemsAuthoringHandle>(null);
  const [rows, setRows] = useState(() => [newRow()]);
  const [showTestErrors, setShowTestErrors] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { title: "", description: "", prerequisites: "", learning_outcomes: "", tags: "", kind: "text" },
  });
  const kind = form.watch("kind");
  // The test cases and the systems files are kept outside the form, so note any typing.
  const [touched, setTouched] = useState(false);
  const guard = useLeaveGuard(touched || form.formState.isDirty);

  const applyDraft = (draft: GeneratedProblemDraft) => {
    form.setValue("title", draft.title, { shouldValidate: true, shouldDirty: true });
    form.setValue("description", draft.description, { shouldValidate: true, shouldDirty: true });

    if (isSystems && draft.systems) {
      systemsRef.current?.applyDraft(draft.systems);
      toast.success("Draft applied to the systems editor — review the build, files and tests before saving");
    } else if (draft.testCases?.length) {
      const { testCases } = draft;
      setRows((prev) => appendRows(prev, testCases));
      toast.success(`Draft applied with ${testCases.length} test case${testCases.length === 1 ? "" : "s"} — review before saving`);
    } else {
      toast.success("Draft applied — review and edit before saving");
    }
  };

  const onSubmit = async ({ kind, ...details }: FormValues) => {
    let problem: NewProblem;
    if (isSystems) {
      const systems = systemsRef.current?.getPayload();
      if (!systems) return; // It has said what is wrong.
      problem = { ...details, ...systems };
    } else {
      if (kind !== "image" && rows.some((row) => !row.expectedOutput.trim())) {
        setShowTestErrors(true);
        // An error inside a collapsed test case would not be seen.
        setRows((prev) => prev.map((row) => (row.expectedOutput.trim() ? row : { ...row, collapsed: false })));
        toast.error("Every test case needs an expected output");
        setTimeout(() => document.querySelector("[data-form-error]")?.scrollIntoView({ block: "center" }));
        return;
      }
      problem = { ...details, outputType: kind === "sql" ? "text" : kind, testCases: rows.map((row) => toTestCase(row, kind)) };
    }

    try {
      await createProblem(problem);
      toast.success(`Problem "${problem.title}" created successfully`);
      guard.leave("/instructor/dashboard");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not create the problem"));
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <div className="mb-8">
        <BackButton onClick={() => navigate("/instructor/dashboard")} className="mb-6">
          Back to Dashboard
        </BackButton>
        <h1 className="text-2xl font-bold">Create Problem</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Define a coding problem with test cases for your students.
        </p>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} onChange={() => setTouched(true)} className="space-y-8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Label className="text-sm">Problem kind:</Label>
              <Button type="button" size="sm" variant={!isSystems ? "default" : "outline"} onClick={() => setIsSystems(false)}>Standard</Button>
              <Button type="button" size="sm" variant={isSystems ? "default" : "outline"} onClick={() => setIsSystems(true)}>Systems (C)</Button>
            </div>
            {aiEnabled && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDraftOpen(true)}
                className="flex items-center gap-1 text-primary"
                title={
                  isSystems
                    ? "Describe the problem and let AI draft the title, description, build, files and tests"
                    : "Describe the problem and let AI draft the title, description and test cases"
                }
              >
                <Sparkles size={14} />
                Draft with AI
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-6">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Title <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. Binary Search Implementation"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="kind"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Problem Type</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a problem type" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="text">Text (stdout comparison)</SelectItem>
                        <SelectItem value="image">Image (PNG, manually graded)</SelectItem>
                        <SelectItem value="sql">SQL (query result, canonical text comparison)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormDescription>
                      {kind === "image"
                        ? 'Image problems skip automatic grading — the judge captures the PNG the program produces and an instructor reviews it by hand.'
                        : kind === "sql"
                        ? 'Relabels the test case fields below for the SQL convention (setup SQL / canonical result) and lets you generate expected output from a reference query instead of hand-formatting it. Select "SQL" as a language when creating the assignment.'
                        : 'The program\'s stdout is compared against the expected output for each test case.'}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="tags"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tags</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. sorting, recursion, arrays"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Comma-separated list of tags.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="space-y-6">
              <FormField
                control={form.control}
                name="prerequisites"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Prerequisites</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Knowledge or skills required to solve this problem"
                        className="min-h-[100px]"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="learning_outcomes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Learning Outcomes</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="What students will learn by solving this problem"
                        className="min-h-[100px]"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          <div className="space-y-6">
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Description <span className="text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <MarkdownEditor
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      placeholder="Detailed problem description with examples — Markdown supported"
                      minHeight={220}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {isSystems
            ? <SystemsAuthoring ref={systemsRef} />
            : <TestCasesEditor rows={rows} setRows={setRows} kind={kind} showErrors={showTestErrors} getProblem={form.getValues} />}

          <div className="flex justify-end gap-4 pt-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate("/instructor/dashboard")}
            >
              Cancel
            </Button>
            <Button type="submit" className="gap-2">
              <Save size={16} />
              Create Problem
            </Button>
          </div>
        </form>
      </Form>
      {guard.dialog}

      <AiDraftDialog
        open={draftOpen}
        onClose={() => setDraftOpen(false)}
        kind={kind}
        isSystems={isSystems}
        replaces={!!(form.getValues("title").trim() || form.getValues("description").trim())}
        onApply={applyDraft}
      />
    </div>
  );
};

export default ProblemCreation;
