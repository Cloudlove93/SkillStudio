import * as React from 'react';
import { Slider as SliderPrimitive } from 'radix-ui';

import { cn } from '@/lib/utils';

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  const thumbCount = (value ?? defaultValue ?? [min]).length;

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        'relative flex w-full touch-none select-none items-center data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative h-[5px] w-full grow overflow-hidden rounded-full bg-[#dedee8] dark:bg-white/12"
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className="absolute h-full bg-[#1b1b23] dark:bg-[#e8eaf2]"
        />
      </SliderPrimitive.Track>
      {Array.from({ length: thumbCount }).map((_, index) => (
        <SliderPrimitive.Thumb
          key={index}
          data-slot="slider-thumb"
          className="relative z-10 block size-4 shrink-0 rounded-full border-2 border-[#1b1b23] bg-white shadow-[0_1px_3px_rgba(27,27,35,0.18)] transition-shadow hover:ring-4 hover:ring-black/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-black/10 dark:border-[#e8eaf2] dark:bg-[#e8eaf2] dark:hover:ring-white/10 dark:focus-visible:ring-white/15"
        />
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
