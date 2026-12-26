import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Bridge } from "../bridge";
import { FeedbackButton } from "../shell/Feedback";
import { isModalOpen } from "../ui/focus";
import { NavIcon } from "../ui/icons";
import { Tooltip } from "../ui/Tooltip";
import type { TierId } from "../work/work";
import { HelpPanel } from "./HelpPanel";

type Props = { bridge: Bridge; wide: boolean; tier: TierId; screen: string } | { bridge?: never };

export function HelpEntry(props: Props) {
  const [open, setOpen] = useState(false);
  const wide = props.bridge ? props.wide : true;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "F1" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        // Đang mở hộp thoại thì hướng dẫn sẽ nằm khuất phía sau.
        if (!isModalOpen()) setOpen(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const button = (
    <button type="button" aria-label="Hướng dẫn" onClick={() => setOpen(true)}
      className={`press flex min-h-10 short:min-h-9 cursor-pointer items-center rounded-[10px] text-callout text-on-rail hover:bg-on-rail-wash ${wide ? "gap-3 px-3" : "w-11 justify-center"}`}>
      <NavIcon name="book" />
      {wide && "Hướng dẫn"}
    </button>
  );
  return <>
    {wide ? button : <Tooltip label="Hướng dẫn" side="right">{button}</Tooltip>}
    {props.bridge && <FeedbackButton bridge={props.bridge} wide={wide} onHelp={() => setOpen(true)} />}
    {open && createPortal(<HelpPanel tier={props.bridge ? props.tier : null} screen={props.bridge ? props.screen : null}
      onClose={() => setOpen(false)} />, document.body)}
  </>;
}
