'use client';

import { ArrowRight, Clock3, Sparkles, X } from 'lucide-react';
import { animate, motion, useReducedMotion } from 'motion/react';
import Image from 'next/image';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { DEFAULT_BRAND } from '@/lib/brand/brand-config';
import type { IcebreakerHook } from '@/lib/icebreaker/types';
import { games, type IcebreakerGame } from './games';
import styles from './icebreaker.module.css';

interface IcebreakerStageProps {
  course?: { name: string; hook: IcebreakerHook };
  showSummary: boolean;
  continuation: ReactNode;
  onSelect: (domain: string) => void;
  onReveal: (domain: string, answerIndex: number) => void;
  onSkip: (domain: string | null) => void;
  onContinue: () => void;
}

function ResultValue({ value }: { value: string }) {
  const text = useRef<HTMLSpanElement>(null);
  const reducedMotion = useReducedMotion();
  useLayoutEffect(() => {
    const target = text.current;
    const match = value.match(/^(.*?)([−+-]?\d+(?:\.\d+)?)(.*)$/u);
    if (!target || !match || reducedMotion) return;
    const [, prefix, number, suffix] = match;
    if (number.length > 15) return;
    const decimals = number.split('.')[1]?.length ?? 0;
    const update = (progress: number) => {
      target.textContent =
        prefix +
        (Number(number.replace('−', '-')) * progress).toFixed(decimals).replace('-', '−') +
        suffix;
    };
    update(0);
    const animation = animate(0, 1, {
      duration: 1.2,
      ease: 'easeOut',
      onUpdate: update,
      onComplete: () => {
        target.textContent = value;
      },
    });
    return () => {
      animation.stop();
      target.textContent = value;
    };
  }, [value, reducedMotion]);
  return (
    <span ref={text} aria-hidden="true">
      {value}
    </span>
  );
}

export function IcebreakerStage({
  course,
  showSummary,
  continuation,
  onSelect,
  onReveal,
  onSkip,
  onContinue,
}: IcebreakerStageProps) {
  const [selected, setSelected] = useState<IcebreakerGame | null>(null);
  const [guess, setGuess] = useState<number | null>(null);
  const reducedMotion = useReducedMotion();
  const game = course?.hook ?? selected;
  const revealed = game !== null && guess !== null;
  const phase = showSummary ? 'summary' : revealed ? 'reveal' : game ? 'question' : 'choose';
  const heading = useRef<HTMLHeadingElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const autoContinue = useEffectEvent(onContinue);

  useEffect(() => {
    if (phase !== 'reveal') return;
    timer.current = window.setTimeout(() => autoContinue(), 2400);
    return () => window.clearTimeout(timer.current);
  }, [phase]);

  useEffect(() => {
    if (phase === 'question' || phase === 'reveal') heading.current?.focus({ preventScroll: true });
  }, [phase]);

  function choose(card: IcebreakerGame) {
    onSelect(card.domain);
    setSelected(card);
  }

  function reveal(index: number) {
    if (!game || guess !== null) return;
    setGuess(index);
    onReveal(game.domain, index);
  }

  function leave(skip: boolean) {
    window.clearTimeout(timer.current);
    if (skip) onSkip(game?.domain ?? null);
    else onContinue();
  }

  const result = game ? (game.result ?? game.options[game.answerIndex]) : '';
  const right = guess === game?.answerIndex;
  const reaction =
    selected?.reactions[right ? 0 : 1] ??
    (right
      ? '猜中了！带着这个发现，我们接着往下聊。'
      : '这个答案有点意外吧？带着刚才的猜想，我们接着往下聊。');

  return (
    <div className={styles.stage} data-phase={phase} data-testid="icebreaker">
      {!showSummary && (
        <header className={styles.header}>
          <span className={styles.brand}>
            <Image src={DEFAULT_BRAND.markSrc} alt="" width={30} height={30} unoptimized />
            {DEFAULT_BRAND.productName}
          </span>
          <button className={styles.skip} type="button" onClick={() => leave(true)}>
            先不玩了 <X size={14} aria-hidden="true" />
          </button>
        </header>
      )}

      <div
        className={styles.main}
        role={showSummary ? 'region' : 'main'}
        aria-label={showSummary ? '同桌对话' : undefined}
        data-stage-content
      >
        {phase === 'choose' && (
          <>
            <div className={styles.intro}>
              <span className={styles.kicker}>约 30 秒 · 猜一个反直觉的答案</span>
              <h1>先别急着学，先猜一个。</h1>
              <p>挑一张你最想猜的。猜错也没关系，答案往往比你想的更有意思。</p>
            </div>
            <div className={styles.cards}>
              {games.map((card) => (
                <button
                  key={card.id}
                  className={styles.card}
                  onClick={() => choose(card)}
                  type="button"
                >
                  <span className={styles.cardTop}>
                    <span className={styles.domain}>
                      <Clock3 size={16} aria-hidden="true" />
                      {card.domain}
                    </span>
                    <span className={styles.teaser}>{card.teaser}</span>
                  </span>
                  <span className={styles.cardBottom}>
                    约 30 秒 <ArrowRight size={18} aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {phase === 'question' && game && (
          <>
            <div className={styles.progress}>
              <div className={styles.track} aria-hidden="true" />
              <div className={styles.meta}>
                <span>
                  {course ? `来自《${course.name}》课程链接 · 这门课的第 1 个问题` : game.domain}
                </span>
                <span>约 30 秒</span>
              </div>
            </div>
            <div className={styles.prompt}>
              <h1 ref={heading} tabIndex={-1}>
                {game.question}
              </h1>
              {game.context && <p>{game.context}</p>}
            </div>
            <div className={styles.answers}>
              {game.options.map((option, index) => (
                <button
                  type="button"
                  key={index}
                  onClick={() => reveal(index)}
                  className={styles.option}
                >
                  {option}
                  {selected?.hints[index] && <small>{selected.hints[index]}</small>}
                </button>
              ))}
            </div>
          </>
        )}

        {revealed && (
          <motion.article
            layout={!reducedMotion}
            layoutDependency={phase}
            transition={{ layout: { duration: 0.32, ease: [0.32, 0.72, 0, 1] } }}
            className={styles.resultCard}
            aria-label="破冰结果"
          >
            <div className={styles.resultLabel}>
              <span>{showSummary ? `同桌 · ${game.domain} · 刚才的破冰` : '揭晓'}</span>
              <span className={styles.guess}>你猜：{game.options[guess]}</span>
            </div>
            <div className={styles.resultLine}>
              <h1
                className={result.length > 12 ? styles.longValue : styles.value}
                data-short-metric={
                  /^[+−-]?\d{1,5}(?:\.\d{1,2})?\s*[^\d\s]{0,3}$/u.test(result) || undefined
                }
                ref={heading}
                tabIndex={-1}
                aria-label={`答案是${result}`}
              >
                {showSummary ? result : <ResultValue value={result} />}
              </h1>
              {game.detail && <span className={styles.detail}>{game.detail}</span>}
            </div>
            <p className={styles.explanation}>{game.explanation}</p>
          </motion.article>
        )}
        {showSummary && continuation}
      </div>

      {phase === 'reveal' && (
        <footer className={styles.footer}>
          <div className={styles.companion}>
            <span className={styles.avatar} aria-hidden="true">
              <Sparkles size={20} />
            </span>
            <div className={styles.bubble}>
              <span>同桌</span>
              {reaction}
            </div>
          </div>
          <div className={styles.next}>
            <span>2.4 秒后自动继续</span>
            <button type="button" onClick={() => leave(false)}>
              继续 <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
