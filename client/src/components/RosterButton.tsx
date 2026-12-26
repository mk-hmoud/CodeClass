import { useRef } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { readRoster, RosterRow } from "@/lib/roster";

type Props = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & Pick<ButtonProps, "variant"> & {
  size?: "default" | "sm";
  /** Gets the students in the file. Not called for a file that cannot be used; the user is told why. */
  onStudents: (students: RosterRow[]) => void;
};

/** A button that asks for a roster CSV and hands its students on. */
const RosterButton = ({ onStudents, ...button }: Props) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const students = await readRoster(file);
    input.value = ""; // So that the same file can be picked again.
    if (students) onStudents(students);
  };

  return (
    <>
      <input type="file" accept=".csv" ref={inputRef} className="hidden" onChange={handleFile} />
      <Button {...button} onClick={() => inputRef.current?.click()} />
    </>
  );
};

export default RosterButton;
