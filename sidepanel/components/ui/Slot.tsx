import * as React from 'react'

type SlotProps = React.PropsWithChildren<Record<string, any>>

export function Slot(props: SlotProps) {
  const { children, ...rest } = props
  const child = React.Children.only(children) as React.ReactElement
  return React.cloneElement(child, rest)
}

export default Slot
