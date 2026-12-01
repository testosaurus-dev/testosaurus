type TabListener = (tab: string) => void;

interface TabsController {
  select: (tab: string, moveFocus?: boolean) => void;
  onChange: (listener: TabListener) => void;
}

interface PlaybackOptions {
  element: Element;
  duration: number;
  frame: (elapsed: number) => void;
  state: (playing: boolean) => void;
  complete: () => void;
}

interface Playback {
  play: (restart?: boolean) => void;
  pause: () => void;
  seek: (position: number) => void;
  isPlaying: () => boolean;
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function enhanceTabs(root: HTMLElement): TabsController {
  const tabs = Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]'));
  const panels = Array.from(root.querySelectorAll<HTMLElement>('[role="tabpanel"]'));
  const listeners = new Set<TabListener>();
  const select = (tab: string, moveFocus = false) => {
    tabs.forEach((button) => {
      const selected = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && moveFocus) button.focus();
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.panel !== tab;
    });
    root.dataset.activeTab = tab;
    listeners.forEach((listener) => listener(tab));
  };
  tabs.forEach((button, index) => {
    button.addEventListener('click', () => select(button.dataset.tab ?? ''));
    button.addEventListener('keydown', (event) => {
      const target =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : event.key === 'ArrowRight' || event.key === 'ArrowDown'
              ? (index + 1) % tabs.length
              : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
                ? (index - 1 + tabs.length) % tabs.length
                : -1;
      if (target < 0) return;
      event.preventDefault();
      select(tabs[target].dataset.tab ?? '', true);
    });
  });
  select(root.dataset.initialTab ?? tabs[0]?.dataset.tab ?? '');
  root.dataset.enhanced = 'true';
  return { select, onChange: (listener) => listeners.add(listener) };
}

function createPlayback(opts: PlaybackOptions): Playback {
  let elapsed = 0;
  let playing = false;
  let visible = false;
  let frameId = 0;
  let lastTimestamp = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canAnimate = () => playing && visible && !document.hidden && !reducedMotion.matches;
  const tick = (timestamp: number) => {
    frameId = 0;
    if (!canAnimate()) {
      lastTimestamp = 0;
      return;
    }
    if (lastTimestamp) elapsed = Math.min(opts.duration, elapsed + timestamp - lastTimestamp);
    lastTimestamp = timestamp;
    opts.frame(elapsed);
    if (elapsed >= opts.duration) {
      playing = false;
      lastTimestamp = 0;
      opts.state(false);
      opts.complete();
      return;
    }
    frameId = requestAnimationFrame(tick);
  };
  const sync = () => {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    lastTimestamp = 0;
    if (canAnimate()) frameId = requestAnimationFrame(tick);
  };
  const observer = new IntersectionObserver(
    (entries) => {
      visible = entries[0]?.isIntersecting ?? false;
      sync();
    },
    { threshold: 0.05 }
  );
  observer.observe(opts.element);
  document.addEventListener('visibilitychange', sync);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && playing) {
      playing = false;
      elapsed = opts.duration;
      opts.frame(elapsed);
      opts.state(false);
      opts.complete();
    }
    sync();
  });
  return {
    play(restart = false) {
      if (restart || elapsed >= opts.duration) elapsed = 0;
      if (reducedMotion.matches) {
        elapsed = opts.duration;
        opts.frame(elapsed);
        opts.state(false);
        opts.complete();
        return;
      }
      playing = true;
      opts.frame(elapsed);
      opts.state(true);
      sync();
    },
    pause() {
      playing = false;
      opts.state(false);
      sync();
    },
    seek(position) {
      elapsed = Math.max(0, Math.min(opts.duration, position));
      opts.frame(elapsed);
      lastTimestamp = 0;
    },
    isPlaying: () => playing
  };
}

export function initProductStory() {
  const story = document.querySelector<HTMLElement>('#product');
  const evidence = story?.querySelector<HTMLElement>('[data-tabs="evidence"]');
  if (!story || !evidence) return;
  const tabs = enhanceTabs(evidence);
  const chapters = Array.from(story.querySelectorAll<HTMLElement>('[data-chapter]'));
  const highlightChapter = (chapter: string) => chapters.forEach((element) => element.classList.toggle('is-current', element.dataset.chapter === chapter));

  const replayToggle = story.querySelector<HTMLButtonElement>('[data-replay-toggle]');
  const replayControls = story.querySelector<HTMLElement>('[data-replay-controls]');
  const seek = story.querySelector<HTMLInputElement>('[data-replay-seek]');
  const replayTime = story.querySelector<HTMLOutputElement>('[data-replay-time]');
  const replayMessage = story.querySelector<HTMLElement>('[data-replay-message]');
  const replayScene = story.querySelector<HTMLElement>('[data-replay-scene]');
  const replayPanel = story.querySelector<HTMLElement>('#report-replay');
  if (replayToggle && replayControls && seek && replayTime && replayMessage && replayScene && replayPanel) {
    replayControls.hidden = false;
    const timeline = createPlayback({
      element: replayPanel,
      duration: 8000,
      frame: (elapsed) => {
        seek.value = String(elapsed / 1000);
        replayTime.value = `0:0${Math.floor(elapsed / 1000)} / 0:08`;
        const scene = elapsed < 2600 ? 0 : elapsed < 5000 ? 1 : 2;
        replayScene.dataset.replayScene = String(scene);
        replayMessage.textContent = ['Checkout opened', 'Pay clicked', 'No confirmation appears'][scene];
      },
      state: (playing) => {
        replayToggle.textContent = playing ? 'Pause replay' : 'Play replay';
        replayPanel.dataset.playing = String(playing);
      },
      complete: () => {
        replayToggle.textContent = 'Replay again';
      }
    });
    replayToggle.addEventListener('click', () => (timeline.isPlaying() ? timeline.pause() : timeline.play()));
    seek.addEventListener('input', () => {
      timeline.pause();
      timeline.seek(Number(seek.value) * 1000);
    });
    tabs.onChange((tab) => {
      if (tab !== 'replay') timeline.pause();
    });
  }

  tabs.onChange((tab) => highlightChapter(tab === 'summary' || tab === 'console' ? 'understand' : 'capture'));
  story.querySelectorAll<HTMLButtonElement>('[data-show-evidence]').forEach((button) => {
    button.hidden = false;
    button.addEventListener('click', () => {
      tabs.select(button.dataset.showEvidence ?? 'screenshot');
      if (window.innerWidth <= 800) evidence.scrollIntoView({ behavior: prefersReducedMotion() ? 'instant' : 'smooth', block: 'start' });
    });
  });
  document.querySelectorAll<HTMLElement>('[data-agent-evidence]').forEach((link) => {
    link.addEventListener('click', () => tabs.select(link.dataset.agentEvidence ?? 'screenshot'));
  });

  const handoffActions = story.querySelector<HTMLElement>('[data-handoff-actions]');
  const issuePreview = story.querySelector<HTMLDetailsElement>('#issue-preview');
  const issueTitle = story.querySelector<HTMLElement>('[data-issue-title]');
  const issueStatus = story.querySelector<HTMLElement>('[data-issue-status]');
  if (handoffActions && issuePreview && issueTitle && issueStatus) {
    handoffActions.hidden = false;
    handoffActions.querySelectorAll<HTMLButtonElement>('[data-issue-target]').forEach((button) => {
      button.addEventListener('click', () => {
        const target = button.dataset.issueTarget ?? 'GitHub';
        issueTitle.textContent = `${target} issue preview`;
        issuePreview.open = true;
        issueStatus.textContent = `${target} example ready. No issue was created.`;
        highlightChapter('act');
      });
    });
  }
}

export function initAgentStory() {
  const story = document.querySelector<HTMLElement>('#agents');
  const toolTabs = story?.querySelector<HTMLElement>('[data-tabs="agent"]');
  const toggle = story?.querySelector<HTMLButtonElement>('[data-workflow-toggle]');
  const controls = story?.querySelector<HTMLElement>('.agent-workflow-controls');
  const status = story?.querySelector<HTMLElement>('#agent-status');
  if (!story || !toolTabs || !toggle || !controls || !status) return;
  const tabs = enhanceTabs(toolTabs);
  controls.hidden = false;
  let lastStep = -1;
  let autoSelecting = false;
  let done = true;
  const steps = ['list', 'issue', 'fix'];
  const playback = createPlayback({
    element: story,
    duration: 6600,
    frame: (elapsed) => {
      const index = Math.min(2, Math.floor(elapsed / 2200));
      if (index === lastStep) return;
      lastStep = index;
      autoSelecting = true;
      tabs.select(steps[lastStep]);
      autoSelecting = false;
      story.dataset.workflowStep = String(lastStep + 1);
    },
    state: (playing) => {
      story.dataset.workflow = playing ? 'playing' : done ? 'complete' : 'paused';
      toggle.textContent = playing ? 'Pause workflow' : done ? 'Replay workflow' : 'Resume workflow';
    },
    complete: () => {
      done = true;
      autoSelecting = true;
      tabs.select('issue');
      autoSelecting = false;
      story.dataset.workflow = 'complete';
      story.dataset.workflowStep = '3';
      toggle.textContent = 'Replay workflow';
      status.textContent = 'Evidence ready for your agent to work from.';
    }
  });
  toggle.addEventListener('click', () => {
    if (playback.isPlaying()) {
      playback.pause();
      status.textContent = 'Workflow paused. Inspect a tool result or resume.';
      return;
    }
    const restart = done;
    done = false;
    if (restart) lastStep = -1;
    status.textContent = prefersReducedMotion() ? 'Evidence ready for your agent to work from.' : 'Replaying the example: rank the issues, read the evidence, record the fix.';
    playback.play(restart);
  });
  tabs.onChange(() => {
    if (autoSelecting) return;
    done = true;
    playback.pause();
    story.dataset.workflow = 'complete';
    status.textContent = 'Evidence ready for your agent to work from.';
  });
  toolTabs.addEventListener('focusin', (event) => {
    if (!(event.target instanceof HTMLElement) || !event.target.closest('[role="tabpanel"]') || !playback.isPlaying()) return;
    playback.pause();
    status.textContent = 'Workflow paused. Inspect a tool result or resume.';
  });
}

export function initCopyButtons() {
  document.querySelectorAll<HTMLButtonElement>('[data-copy-source]').forEach((button) => {
    const status = button.closest<HTMLElement>('[data-copy-scope]')?.querySelector<HTMLElement>('[data-copy-status]');
    if (!status || button.dataset.copyReady === 'true') return;
    button.dataset.copyReady = 'true';
    button.hidden = false;
    button.addEventListener('click', async () => {
      const source = document.getElementById(button.dataset.copySource ?? '');
      if (!source) return;
      try {
        await navigator.clipboard.writeText(source.textContent ?? '');
        status.textContent = 'Copied to clipboard.';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(source);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        status.textContent = 'Copy unavailable. Select the text and copy it.';
      }
    });
  });
}

export function initInstallSection() {
  const section = document.querySelector<HTMLElement>('#install');
  const installTabs = section?.querySelector<HTMLElement>('[data-tabs="install"]');
  const status = section?.querySelector<HTMLElement>('#install-status');
  if (!section || !installTabs || !status) return;
  const tabs = enhanceTabs(installTabs);
  tabs.onChange(() => {
    status.textContent = '';
  });
  initCopyButtons();
}
