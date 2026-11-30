"use client";
// Traducción de revisión (español → turco) aplicada a lo que se muestra en pantalla. Solo se monta con las opciones de
// desarrollador habilitadas y el turco elegido en Mi cuenta. Cambia únicamente textos visibles y atributos de ayuda
// (placeholder, aria-label, title); nunca valores de formularios, datos guardados, cálculos ni permisos.
// Los textos sin traducción quedan en español y se listan en window.__i18nMissing para completarlos.
import { useEffect } from "react";
import { DEV_OPTIONS_ENABLED } from "@/lib/dev-config";
import { getLang, setLang, translateText } from "@/lib/i18n";

const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE", "NOSCRIPT"]);
const ATTRS = ["placeholder", "aria-label", "title", "data-label"];

declare global {
  interface Window { __i18nMissing?: Map<string, number> }
}

export default function DomTranslator() {
  useEffect(() => {
    if (!DEV_OPTIONS_ENABLED) return;
    // Enlace directo de revisión: ?idioma=tr o ?idioma=es (solo compilaciones con opciones de desarrollador).
    const q = new URLSearchParams(location.search).get("idioma");
    if ((q === "tr" || q === "es") && q !== getLang()) {
      setLang(q);
      location.replace(location.pathname);
      return;
    }
    if (getLang() !== "tr") return;
    // El idioma real de la revisión se declara para lectores de pantalla; la traducción automática del navegador
    // queda desactivada en el documento, sin impedir que este diccionario traduzca la interfaz.
    document.documentElement.lang = "tr";
    document.documentElement.dataset.reviewLang = "tr";
    const missing = (window.__i18nMissing = window.__i18nMissing ?? new Map());
    // React puede dividir un texto en varios nodos ("5", " u. · ", "3", " disp."): se traduce el texto completo del
    // elemento y se recuerda el original de cada nodo, para retraducir cuando React cambie uno de ellos.
    const ours = new WeakMap<Text, string>();
    const orig = new WeakMap<Text, string>();
    const source = (n: Text) => {
      const v = n.nodeValue ?? "";
      if (ours.get(n) === v && orig.has(n)) return orig.get(n)!;
      orig.set(n, v);
      return v;
    };
    const put = (n: Text, v: string) => {
      ours.set(n, v);
      if (n.nodeValue !== v) n.nodeValue = v;
    };
    const note = (s: string) => {
      const k = s.trim();
      if (k.length > 2 && /[a-záéíóúñ]{3}/i.test(k) && !/^[\d\s.,:%$₲+\-−/()]+$/.test(k)) missing.set(k, (missing.get(k) ?? 0) + 1);
    };
    const skipped = (el: Element | null) => {
      for (let e = el; e; e = e.parentElement) if (SKIP.has(e.tagName) || e.hasAttribute("data-no-translate")) return true;
      return false;
    };
    const group = (el: Element | null): Text[] | null => {
      if (!el || el.childNodes.length < 2) return null;
      const kids = [...el.childNodes];
      return kids.every((k) => k.nodeType === Node.TEXT_NODE) ? (kids as Text[]) : null;
    };
    const text = (n: Text) => {
      if (skipped(n.parentElement)) return;
      const g = group(n.parentElement);
      if (g) {
        const parts = g.map(source);
        const joined = parts.join("");
        if (!joined.trim()) return;
        const out = translateText(joined);
        if (out !== null) g.forEach((k, i) => put(k, i === 0 ? out : ""));
        else { g.forEach((k, i) => put(k, parts[i])); note(joined); }
        return;
      }
      const v = source(n);
      if (!v.trim()) return;
      const out = translateText(v);
      if (out !== null) put(n, out);
      else { put(n, v); note(v); }
    };
    const attrs = (el: Element) => {
      if (el.hasAttribute("data-no-translate") || skipped(el.parentElement)) return;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (!v) continue;
        const out = translateText(v);
        if (out !== null && out !== v) el.setAttribute(a, out);
      }
    };
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return text(root as Text);
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      attrs(root as Element);
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === Node.TEXT_NODE ? text(n as Text) : attrs(n as Element);
    };
    walk(document.body);
    const title = () => { const t = translateText(document.title); if (t) document.title = t; };
    title();
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") text(m.target as Text);
        else if (m.type === "attributes") attrs(m.target as Element);
        else m.addedNodes.forEach(walk);
      }
      title();
    });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => mo.disconnect();
  }, []);
  return null;
}
