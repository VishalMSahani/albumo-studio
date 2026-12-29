"use client";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

/** Keep one dialog mounted and ease its content height as the task changes. */
export function FlowStage({
  step,
  children,
}: {
  step: string;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const element = content.current;
    if (!element) return;
    // Read layout size; the modal entrance scale must not shrink this measurement.
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const element = content.current;
    if (!element) return;
    element.parentElement?.parentElement?.scrollTo({
      top: 0,
      behavior: "instant",
    });
    element
      .querySelector<HTMLElement>("[data-stage-focus]")
      ?.focus({ preventScroll: true });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = element.animate(
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 200, easing: "cubic-bezier(0.22,1,0.36,1)" },
    );
    return () => animation.cancel();
  }, [step]);
  return (
    <div
      data-flow-stage
      className="overflow-clip motion-safe:transition-[height] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.32,0.72,0,1)]"
      style={height ? { height } : undefined}
    >
      <div ref={content} data-flow-content>
        {children}
      </div>
    </div>
  );
}
