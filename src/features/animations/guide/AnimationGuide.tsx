// The library of everything the Animation tab can do: a list in the left panel, and a window over the canvas with the page
// of one, where the effect plays on top, and below it is how to set it up and what can be changed. The list stays as it is
// beside the window, so looking at the next effect is one click. An effect gets its page by being one: the pages
// are made from the tab's own lists (guideEntries.ts) and the code Stacki writes, so a new one only needs what those ask.
//
// Only the open page plays. Its example is a small page of its own (animationExample.html), because the scripts of an
// animation look for their elements in the whole document.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { CodeBlock, CodeInline } from '../../../ui/CodeBlock';
import DockableWindow from '../../../ui/DockableWindow';
import { CloseIcon } from '../../../ui/Icons';
import { PanelHeader } from '../../../ui/PanelHeader';
import { entryTitle, SELECT_TEXTS, setupChoices } from './guideLabels';
import { exampleCodeIn, isEscapeMessage, type ExampleCode } from './exampleMessage';
import { CHANGE_TEXTS } from './guideChanges';
import { GUIDE_GROUPS, type GuideEntry } from './guideEntries';
import { setGuidePreset } from './guidePreset';
import { changesNote, GUIDE_TEXT, START_NOTE, startSteps } from './guideText';
import './guide.css';

interface AnimationGuideProps {
  /** Shows the Animation tab, which has taken over the chosen settings. */
  readonly onUse: () => void;
}

const VALUE_LENGTH_SHOWN = 32; // A longer one is easier to read in the code below.

const WINDOW_SIZE = { width: 520, height: 660 } as const;
const WINDOW_SIZE_MIN = { width: 320, height: 280 } as const;

// Selecting an element on the canvas shows the Navigator in the guide's place, and coming back is to the same place in it.
let lastScrollPx = 0;

export default function AnimationGuide({ onUse }: AnimationGuideProps) {
  const [open, setOpen] = useState<GuideEntry>();
  const close = (): void => setOpen(undefined);
  // The window is out of the way for what comes next, which is to select an element on the canvas.
  const use = (entry: GuideEntry): void => {
    close();
    setGuidePreset(entry);
    onUse();
  };
  // Hears the window too: React passes its keys on to where it is made, though it is drawn over the canvas.
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && open !== undefined) {
      event.stopPropagation();
      close();
    }
  };
  return (
    <div className="panel-section grow" onKeyDown={onKeyDown}>
      <GuideList open={open} onOpen={setOpen} />
      {open !== undefined && createPortal(<GuideWindow entry={open} onClose={close} onUse={() => use(open)} />, document.body)}
    </div>
  );
}

interface GuideListProps {
  readonly open: GuideEntry | undefined;
  readonly onOpen: (entry: GuideEntry) => void;
}

function GuideList({ open, onOpen }: GuideListProps) {
  const translate = useTranslate();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (list.current !== null) {
      list.current.scrollTop = lastScrollPx;
    }
  }, []);
  const steps = startSteps({
    tab: translate('animations.tab'),
    when: translate('animations.when'),
    what: translate('animations.what'),
    add: translate('animations.add'),
    interact: translate('preview.interact.label'),
  });
  return (
    <>
      <PanelHeader title={GUIDE_TEXT.title} />
      <div ref={list} className="panel-body guide-body" onScroll={(event) => (lastScrollPx = event.currentTarget.scrollTop)}>
        <section className="guide-section">
          <h3>{GUIDE_TEXT.start}</h3>
          <ol>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p>{START_NOTE}</p>
        </section>
        {GUIDE_GROUPS.map(({ title, entries }) => (
          <section key={entries[0]?.id} className="guide-section">
            <h3>{'key' in title ? translate(title.key) : title.text}</h3>
            <ul>
              {entries.map((entry) => (
                <li key={entry.id}>
                  <button type="button" className="ghost guide-link" aria-current={entry === open} onClick={() => onOpen(entry)}>
                    {translate(entryTitle(entry))}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

interface GuidePageProps {
  readonly entry: GuideEntry;
  readonly title: string;
  readonly onClose: () => void;
  readonly onUse: () => void;
}

interface GuideWindowProps {
  readonly entry: GuideEntry;
  readonly onClose: () => void;
  readonly onUse: () => void;
}

/** Stays where the person put it, whichever effect it shows. */
function GuideWindow({ entry, onClose, onUse }: GuideWindowProps) {
  const translate = useTranslate();
  const title = translate(entryTitle(entry));
  return (
    <DockableWindow
      mode="floating"
      onModeChange={onClose}
      dockToggle="none"
      label={title}
      className="guide-window"
      minimumSize={WINDOW_SIZE_MIN}
      initialSize={WINDOW_SIZE}
      storageKey="stacki.window.animationGuide"
      header={<h2>{title}</h2>}
      trailing={
        <button type="button" className="ghost" data-tooltip={translate('ui.close')} aria-label={translate('ui.close')} onClick={onClose}>
          <CloseIcon size={13} />
        </button>
      }
    >
      <GuidePage key={entry.id} entry={entry} title={title} onClose={onClose} onUse={onUse} />
    </DockableWindow>
  );
}

function GuidePage({ entry, title, onClose, onUse }: GuidePageProps) {
  const translate = useTranslate();
  const { frame, example } = useExample(entry.id, onClose);
  const changes = (example?.values ?? []).flatMap(({ name, value }) => {
    const text = CHANGE_TEXTS[name];
    // What follows the scroll takes as long as the scroll does.
    const idle = value === 'false' || (name === 'duration' && entry.choices.scroll === 'follow');
    return text === undefined || idle ? [] : [{ name, value, text }];
  });
  return (
    // Takes the focus of a click on its text, which would else go to the page, where the guide does not hear Escape.
    <div className="guide-body guide-page" tabIndex={-1}>
      <iframe ref={frame} className="guide-example" title={title} src={`animationExample.html#${entry.id}`} />
      {entry.tip !== undefined && <p>{entry.tip}</p>}
      <section className="guide-section">
        <h3>{GUIDE_TEXT.setup}</h3>
        <dl className="guide-setup">
          <div>
            <dt>{GUIDE_TEXT.select}</dt>
            <dd>{SELECT_TEXTS[entry.stage]}</dd>
          </div>
          {setupChoices(entry).map(({ field, value }) => (
            <div key={field}>
              <dt>{translate(field)}</dt>
              <dd>{translate(value)}</dd>
            </div>
          ))}
        </dl>
        <button type="button" className="primary guide-use" onClick={onUse}>
          {GUIDE_TEXT.use}
        </button>
      </section>
      <section className="guide-section">
        <h3>{GUIDE_TEXT.changes}</h3>
        <p>{changesNote(translate('preview.interact.label'))}</p>
        <ul className="guide-changes">
          {changes.map(({ name, value, text }) => (
            <li key={name}>
              <CodeInline text={value.length > VALUE_LENGTH_SHOWN ? name : `${name}: ${value}`} language="javascript" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </section>
      {example !== undefined && (
        <section className="guide-section">
          <h3>{GUIDE_TEXT.code}</h3>
          <CodeBlock text={example.code} language="javascript" className="guide-code" />
        </section>
      )}
    </div>
  );
}

/** The frame an example plays in, and its code once it runs. It runs anew each time it repeats, with the same code. */
function useExample(id: string, onEscape: () => void) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [example, setExample] = useState<ExampleCode>();
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  });
  useEffect(() => {
    const receive = (event: MessageEvent<unknown>): void => {
      if (event.source !== frame.current?.contentWindow) {
        return;
      }
      if (isEscapeMessage(event.data)) {
        escape.current();
      } else {
        const told = exampleCodeIn(event.data);
        setExample((held) => (told === undefined || told.code === held?.code ? held : told));
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  return { frame, example: example?.id === id ? example : undefined };
}
