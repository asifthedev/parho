"use client";

import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Props = Omit<ComponentProps<typeof Button>, "children"> & {
  label: string;
  children: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
};

// An icon-only shadcn Button with a tooltip. The label is also the accessible name.
export default function IconTip({ label, children, side = "bottom", ...buttonProps }: Props) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button aria-label={label} {...buttonProps} />}>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}
