import type { PropsWithChildren } from 'react'
import { cn } from '../../lib/cn'

type CardProps = PropsWithChildren<{ className?: string }>

export function Card({ className, children }: CardProps) {
  return <section className={cn('rounded-xl border border-slate-200 bg-white/90 p-3 shadow-sm', className)}>{children}</section>
}
