import React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

const buttonVariants = cva('ac-ui-btn', {
  variants: {
    variant: {
      primary: 'ac-btn-primary',
      secondary: 'ac-btn-secondary',
      ghost: 'ac-btn-ghost',
    },
    size: {
      sm: 'ac-btn-sm',
      md: 'ac-btn-md',
      icon: 'ac-btn-icon',
    },
  },
  defaultVariants: {
    variant: 'secondary',
    size: 'md',
  },
})

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  ref?: React.Ref<HTMLButtonElement>
}

/** Accessible reusable button aligned with OENEXA Academy design tokens and 44px touch targets. */
export function Button({
  className,
  variant,
  size,
  type = 'button',
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}
