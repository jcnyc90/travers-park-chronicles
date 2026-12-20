import { qaEnabled } from "../app/assets.js";

export function elements() {
  const canvas = document.getElementById("viewport-canvas");
  const ctx = canvas.getContext("2d");
  const zoneFade = document.getElementById("zone-fade");
  const telemetryLine = document.getElementById("telemetry-line");
  const zoneTitleEl = document.getElementById("zone-title");
  const btnZoom = document.getElementById("btn-zoom");
  const btnClues = document.getElementById("btn-clues");
  const mapModal = document.getElementById("map-modal");
  const btnDebug = document.getElementById("btn-debug");
  btnDebug.hidden = !qaEnabled;
  const btnInteract = document.getElementById("btn-interact");
  const btnSave = document.getElementById("btn-save");
  const btnMute = document.getElementById("btn-mute");
  const touchHint = document.getElementById("touch-hint");
  const dialogueBox = document.getElementById("dialogue-box");
  const dialogueSpeaker = document.getElementById("dialogue-speaker");
  const dialogueText = document.getElementById("dialogue-text");
  const docModal = document.getElementById("document-modal");
  const docTitle = document.getElementById("doc-modal-title");
  const docSubtitle = document.getElementById("doc-modal-subtitle");
  const docStatus = document.getElementById("doc-status");
  const docPaper = document.getElementById("doc-paper-content");
  const clueModal = document.getElementById("clue-modal");
  const clueList = document.getElementById("clue-list");
  const saveModal = document.getElementById("save-modal");
  const saveCodeBox = document.getElementById("save-code-box");
  const saveStatus = document.getElementById("save-status");
  const notice = document.getElementById("game-notice");
  function showNotice(message) {
    notice.textContent = message;
    notice.hidden = !message;
  }
  const guide = document.getElementById("btn-guide");
  const mapButton = document.getElementById("btn-map");
  return { canvas, ctx, zoneFade, telemetryLine, zoneTitleEl, btnZoom, btnClues, mapModal, btnDebug, btnInteract, btnSave, btnMute, touchHint, dialogueBox, dialogueSpeaker, dialogueText, docModal, docTitle, docSubtitle, docStatus, docPaper, clueModal, clueList, saveModal, saveCodeBox, saveStatus, notice, guide, mapButton, showNotice };
}
