import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import LabsOnlySwitch from "./LabsOnlySwitch";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { keys, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { localDateTimeIso } from "@/lib/localDate";
import { updateAssignment } from "@/services/AssignmentService";
import { Assignment } from "@/types/Assignment";

const EditForm = ({ assignment, onClose }: { assignment: Assignment; onClose: () => void }) => {
  const reload = useReload();
  // Once students can see it, the publish time stays.
  const [opensAt] = useState(() => {
    const date = assignment.publishDate ? new Date(assignment.publishDate) : null;
    return date && date > new Date() ? localDateTimeIso(date) : null;
  });
  const form = useForm({
    defaultValues: {
      title: assignment.title,
      description: assignment.description,
      publish: opensAt ?? "",
      due: assignment.dueDate ? localDateTimeIso(new Date(assignment.dueDate)) : "",
      attempts: assignment.max_submissions?.toString() ?? "",
      labsOnly: assignment.labsOnly ?? false,
    },
  });
  const saving = form.formState.isSubmitting;
  const publish = form.watch("publish");
  const opensNow = !!publish && new Date(publish) <= new Date();

  const save = async ({ title, description, publish, due, attempts, labsOnly }: { title: string; description: string; publish: string; due: string; attempts: string; labsOnly: boolean }) => {
    try {
      await updateAssignment(assignment.assignmentId, {
        title,
        description,
        due_date: due ? new Date(due).toISOString() : null,
        ...(opensAt && publish !== opensAt ? { publish_date: new Date(publish).toISOString() } : {}),
        max_submissions: attempts ? Number(attempts) : null,
        labs_only: labsOnly,
      });
      await reload(keys.assignment(assignment.assignmentId), keys.classrooms);
      toast.success("Assignment saved");
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not save the assignment"));
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(save)} noValidate className="space-y-4">
        <FormField
          control={form.control}
          name="title"
          rules={{ validate: (value) => value.trim() !== "" || "Enter a title" }}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Title</FormLabel>
              <FormControl><Input {...field} /></FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Description</FormLabel>
              <FormControl><Textarea className="min-h-32" {...field} /></FormControl>
            </FormItem>
          )}
        />
        {opensAt && (
          <FormField
            control={form.control}
            name="publish"
            rules={{ validate: (value) => value !== "" || "Choose when students can see it" }}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Publish</FormLabel>
                <FormControl><Input type="datetime-local" {...field} /></FormControl>
                <FormDescription className={opensNow ? "text-warning" : undefined}>
                  {opensNow
                    ? "This time has already passed. Students will see the assignment immediately."
                    : "Students see the assignment from this moment on. You can change this until then."}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="due"
            rules={{ validate: (value, { publish }) => !opensAt || !value || !publish || new Date(value) > new Date(publish) || "The due date must be after the publish date" }}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Due</FormLabel>
                <FormControl><Input type="datetime-local" {...field} /></FormControl>
                <FormDescription>
                  {assignment.grade_release_mode === "on_deadline" ? "Students see their grades from this moment on." : "Leave empty for no due date."}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="attempts"
            rules={{ validate: (value) => value === "" || (Number.isInteger(Number(value)) && Number(value) > 0) || "Enter a whole number above 0" }}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Attempts per problem</FormLabel>
                <FormControl><Input type="number" min={1} {...field} /></FormControl>
                <FormDescription>Leave empty for no limit.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <LabsOnlySwitch checked={form.watch("labsOnly")} onChange={(checked) => form.setValue("labsOnly", checked)} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
        </DialogFooter>
      </form>
    </Form>
  );
};

/** Changes what may still change once students work on the assignment. */
const EditAssignmentDialog = ({ assignment, open, onClose }: { assignment: Assignment; open: boolean; onClose: () => void }) => (
  <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
    {/* A click beside the dialog would throw away what was typed. */}
    <DialogContent className="max-h-[90vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
      <DialogHeader>
        <DialogTitle>Edit assignment</DialogTitle>
        <DialogDescription>The problems, their points and the way of grading stay as they are.</DialogDescription>
      </DialogHeader>
      <EditForm assignment={assignment} onClose={onClose} />
    </DialogContent>
  </Dialog>
);

export default EditAssignmentDialog;
