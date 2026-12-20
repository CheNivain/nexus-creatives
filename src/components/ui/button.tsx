import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "react";
const styles = cva("btn", {
  variants: {
    variant: {
      default: "primary",
      outline: "",
      ghost: "ghost",
      destructive: "danger",
    },
    size: { default: "", sm: "sm", lg: "lg" },
  },
  defaultVariants: { variant: "default", size: "default" },
});
export function Button({
  asChild,
  variant,
  size,
  className,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof styles> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={twMerge(styles({ variant, size }), className)}
      {...props}
    />
  );
}
