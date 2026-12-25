import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Second window for a projector. The content is rendered from this window
 * through a portal, so it shares the live board state and needs no login.
 */
export function useBeamerWindow(
  title: string,
  onKey: (e: KeyboardEvent) => void,
) {
  const [beamer, setBeamer] = useState<{
      win: Window;
      root: HTMLElement;
    } | null>(null),
    [error, setError] = useState(""),
    keyHandler = useRef(onKey);
  keyHandler.current = onKey;

  function open() {
    if (beamer && !beamer.win.closed) {
      beamer.win.focus();
      return;
    }
    setError("");
    // Prefer the screen the presenter is not on, e.g. the projector.
    const width = 1280,
      height = 720;
    const win = window.open(
      "",
      "wibo-beamer",
      `popup=yes,width=${width},height=${height},left=${Math.max(0, window.screenX + window.outerWidth)},top=${window.screenY}`,
    );
    if (!win) {
      setError(
        uiText("Der Browser hat das zweite Fenster blockiert. Bitte Pop-ups für WiBo erlauben und erneut versuchen."),
      );
      return;
    }
    const doc = win.document;
    doc.open();
    doc.write(
      '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>',
    );
    doc.close();
    doc.documentElement.lang = document.documentElement.lang;
    doc.title = title;
    const base = doc.createElement("base");
    base.href = location.href;
    doc.head.append(base);
    for (const node of document.querySelectorAll(
      'link[rel="stylesheet"], style',
    ))
      doc.head.append(node.cloneNode(true));
    const style = document.documentElement.getAttribute("style");
    if (style) doc.documentElement.setAttribute("style", style);
    doc.documentElement.className = document.documentElement.className;
    doc.body.className = "beamer-body";
    const root = doc.createElement("div");
    root.className = "beamer-root";
    doc.body.append(root);
    setBeamer({ win, root });
  }
  function close() {
    beamer?.win.close();
    setBeamer(null);
  }
  useEffect(() => {
    if (!beamer) return;
    const { win } = beamer;
    const gone = () => setBeamer((b) => (b?.win === win ? null : b));
    const key = (e: KeyboardEvent) => keyHandler.current(e);
    win.addEventListener("pagehide", gone);
    win.addEventListener("keydown", key);
    // A reload or manual close is only visible through polling in some browsers.
    const poll = window.setInterval(() => win.closed && gone(), 1000);
    return () => {
      win.removeEventListener("pagehide", gone);
      win.removeEventListener("keydown", key);
      clearInterval(poll);
    };
  }, [beamer]);
  // Close the projector window together with the presentation.
  useEffect(() => {
    const closeOnUnload = () => beamer?.win.close();
    window.addEventListener("pagehide", closeOnUnload);
    return () => {
      window.removeEventListener("pagehide", closeOnUnload);
      beamer?.win.close();
    };
  }, [beamer]);
  return {
    open,
    close,
    error,
    isOpen: !!beamer,
    fullscreen() {
      void beamer?.win.document.documentElement
        .requestFullscreen?.()
        .catch(() => {});
    },
    portal: (content: React.ReactNode) =>
      beamer ? createPortal(content, beamer.root) : null,
  };
}
