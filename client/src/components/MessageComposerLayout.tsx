import { cn } from "@/lib/utils";
import { DialogContentScrollable } from "@/components/ui/dialog";
import type { ComponentProps } from "react";

/**
 * Estrutura visual única para envio e agendamento.
 * Mantém o compositor em tela cheia em PC, navegador mobile e PWA,
 * evitando alternância entre modal antigo e tela de conversa.
 */
export function MessageComposerContent({
  className,
  ...props
}: ComponentProps<typeof DialogContentScrollable>) {
  return (
    <DialogContentScrollable
      className={cn(
        "h-[100dvh] max-h-[100dvh] w-screen max-w-none rounded-none border-0 p-0",
        className
      )}
      {...props}
    />
  );
}

export const MESSAGE_COMPOSER_HEADER_CLASS =
  "shrink-0 border-b bg-card px-4 py-3 pr-12 text-left";

export const MESSAGE_COMPOSER_BODY_CLASS =
  "flex-1 min-h-0 overflow-y-auto bg-muted/20 p-4 sm:p-5";
