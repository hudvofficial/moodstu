"use client";
import { cn } from "@/lib/utils";
import { useEffect, useRef, type ReactNode } from "react";

// Centered prompt above immersive viewers. Native top layer keeps focus in the prompt.
export function CompactDialog({title, children, close}:{title:string; children:ReactNode; close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} aria-label={title} onCancel={event=>{if(event.target===event.currentTarget)close()}}
    className="fixed inset-0 m-auto w-11/12 max-w-sm rounded-lg bg-bg-card p-5 text-text-primary shadow-lg backdrop:bg-black/50">
    {children}
  </dialog>;
}

/** Same responsive surface as UnifiedModal, with native focus trapping over a photo viewer. */
export function SheetDialog({className,...props}:React.ComponentPropsWithRef<"dialog">){
  return <dialog {...props} className={cn("modal-card mood-sheet text-text-primary backdrop:bg-black/50",className)}/>;
}
