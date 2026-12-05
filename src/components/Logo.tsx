import { BookOpen } from "lucide-react";

export default function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-[34px] items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
        <BookOpen className="size-[18px]" />
      </span>
      <span className="text-lg font-bold tracking-[-0.02em]">Parho</span>
    </span>
  );
}
