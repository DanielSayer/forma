import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Sheet, SheetTrigger, SheetContent, SheetTitle, SheetClose } from "./ui/sheet";
import { Button } from "./ui/button";

export function Panel({
  title,
  className = "",
  trigger,
  children,
}: {
  title: string;
  className?: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        aria-describedby={undefined}
        showCloseButton={false}
        className={`w-full sm:max-w-md gap-0 border-0 ${className}`}
      >
        <div className="panel-header flex items-center justify-between border-b px-6 py-4">
          <SheetTitle className="text-lg tracking-tight">{title}</SheetTitle>
          <SheetClose asChild>
            <Button variant="ghost" size="icon-lg" aria-label={"Close " + title.toLowerCase()}>
              <X />
            </Button>
          </SheetClose>
        </div>
        <aside>{children}</aside>
      </SheetContent>
    </Sheet>
  );
}
