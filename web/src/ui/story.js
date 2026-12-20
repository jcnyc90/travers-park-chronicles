import { GAME_MODES } from "../engine/stateMachine.js";

export function storyController(game) {
  const { state, actions, emptyNotebook, btnClues, dialogueBox, dialogueSpeaker, dialogueText, docModal, docTitle, docSubtitle, docStatus, docPaper, clueModal, clueList, fsm, audio, documents, unlockOnce } = game;

  function updateClueBadge() {
    if (!state.saveState) return;
    btnClues.textContent = state.street ? "Clues" : `Clues (${state.saveState.clues.length})`;
    state.streetUI?.refresh();
  }
  function applyEffects(effects = []) {
    let changed = false;
    let docToOpen = null;
    for (const eff of effects) {
      if (eff.setFlag) {
        state.saveState.flags[eff.setFlag.key] = eff.setFlag.value;
        changed = true;
      }
      if (eff.addClue && !state.saveState.clues.includes(eff.addClue)) {
        state.saveState.clues.push(eff.addClue);
        changed = true;
      }
      if (eff.openDocument) {
        docToOpen = eff.openDocument;
      }
    }
    if (changed) {
      const task = state.street?.data.objective;
      if (task && task.parts.every(key => state.saveState.flags[key])) {
        const lead = documents[task.document].lines.find(line => line.clueId);
        if (!state.saveState.clues.includes(lead.clueId)) {
          state.saveState.clues.push(lead.clueId);
          state.saveState.flags[lead.setsFlag] = true;
          state.activeDialogue.nodes.push(...state.dialogues[task.finish].nodes);
        }
      }
      updateClueBadge();
      actions.autosave();
    }
    return docToOpen;
  }

  function openDocumentById(docId) {
    const doc = documents[docId];
    if (!doc) return;
    docTitle.textContent = doc.title;
    docSubtitle.textContent = doc.subtitle || "";
    docStatus.textContent = "";
    docPaper.innerHTML = "";

    const agency = document.createElement("div");
    agency.className = "doc-agency";
    agency.textContent = doc.agencyHeader;
    docPaper.appendChild(agency);

    const titleEl = document.createElement("div");
    titleEl.className = "doc-title";
    titleEl.textContent = doc.title;
    docPaper.appendChild(titleEl);

    for (const line of doc.lines) {
      if (line.clueId) {
        const btn = document.createElement("button");
        btn.className = "doc-line clue-btn" + (state.saveState.clues.includes(line.clueId) ? " logged" : "");
        btn.textContent = line.text;
        btn.addEventListener("click", () => {
          unlockOnce();
          const effs = [{ addClue: line.clueId }];
          if (line.setsFlag) effs.push({ setFlag: { key: line.setsFlag, value: true } });
          applyEffects(effs);
          btn.classList.add("logged");
          docStatus.textContent = `Logged to Clue Notebook: ${line.clueId}`;
          audio.playBlip(720, 0.07);
        });
        docPaper.appendChild(btn);
      } else {
        const div = document.createElement("div");
        div.className = "doc-line" + (line.redacted ? " redacted" : "");
        div.textContent = line.text;
        docPaper.appendChild(div);
      }
    }

    docModal.hidden = false;
    fsm.setMode(GAME_MODES.DOCUMENT_INSPECT);
  }
  function openClueNotebook() {
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    document.getElementById("btn-record").hidden = state.streetUI?.stage !== 3;
    clueList.innerHTML = "";
    if (state.saveState.clues.length === 0) {
      const li = document.createElement("li");
      li.className = "clue-item";
      li.textContent = state.street?.data.objective.empty || emptyNotebook || "No clues logged yet.";
      clueList.appendChild(li);
    } else {
      for (const c of state.saveState.clues) {
        const li = document.createElement("li");
        li.className = "clue-item";
        li.textContent = c;
        clueList.appendChild(li);
      }
    }
    clueModal.hidden = false;
    fsm.setMode(GAME_MODES.INVENTORY);
  }

  document.getElementById("btn-record").addEventListener("click", () => {
    if (state.streetUI?.stage !== 3 || clueModal.hidden) return;
    clueModal.hidden = true;
    openDocumentById(state.street.data.objective.document);
    docSubtitle.textContent = "Address restored and saved in Clues.";
  });

  function openDialogueById(id) {
    const dlg = state.dialogues[id];
    if (!dlg || !dlg.nodes?.length) return;
    state.activeDialogue = { nodes: [...dlg.nodes], index: 0, pendingDoc: null, dismissOnMove: dlg.dismissOnMove === true };
    fsm.setMode(GAME_MODES.DIALOGUE);
    renderDialogueNode();
    audio.playBlip(540, 0.05);
  }

  function renderDialogueNode() {
    const node = state.activeDialogue.nodes[state.activeDialogue.index];
    dialogueSpeaker.textContent = node.speaker;
    dialogueText.textContent = node.text;
    dialogueBox.hidden = false;
    if (node.effects) {
      const docId = applyEffects(node.effects);
      if (docId) state.activeDialogue.pendingDoc = docId;
    }
  }

  function closeDialogue() {
    state.activeDialogue = null;
    dialogueBox.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  }

  function advanceDialogue() {
    if (!state.activeDialogue) return;
    state.activeDialogue.index++;
    if (state.activeDialogue.index >= state.activeDialogue.nodes.length) {
      const docToOpen = state.activeDialogue.pendingDoc;
      state.activeDialogue = null;
      dialogueBox.hidden = true;
      if (docToOpen) {
        openDocumentById(docToOpen);
      } else {
        fsm.setMode(GAME_MODES.EXPLORE);
      }
    } else {
      renderDialogueNode();
      audio.playBlip(600, 0.04);
    }
  }
  dialogueBox.addEventListener("pointerdown", () => advanceDialogue());
  document.getElementById("btn-close-doc").addEventListener("click", () => {
    docModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  });
  document.getElementById("btn-close-clues").addEventListener("click", () => {
    clueModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  });

  return { updateClueBadge, openClueNotebook, openDialogueById, closeDialogue, advanceDialogue };
}
