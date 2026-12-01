'use client';

import { ArrowRight, Clock3, X } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_BRAND } from '@/lib/brand/brand-config';
import type { IcebreakerHook } from '@/lib/icebreaker/types';
import { games, type IcebreakerGame } from './games';
import styles from './icebreaker.module.css';

interface IcebreakerStageProps {
  course?: { name: string; hook: IcebreakerHook };
  onSelect: (domain: string) => void;
  onReveal: (domain: string, answerIndex: number) => void;
  onSkip: (domain: string | null) => void;
  onContinue: () => void;
}

export function IcebreakerStage({
  course,
  onSelect,
  onReveal,
  onSkip,
  onContinue,
}: IcebreakerStageProps) {
  const [selected, setSelected] = useState<IcebreakerGame | null>(null);
  const [guess, setGuess] = useState<number | null>(null);
  const game = course?.hook ?? selected;
  const revealed = game !== null && guess !== null;
  const phase = revealed ? 'reveal' : game ? 'question' : 'choose';
  const heading = useRef<HTMLHeadingElement>(null);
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

  const result = game ? (game.result ?? game.options[game.answerIndex]) : '';
  return (
    <div className={styles.stage} data-phase={phase} data-testid="icebreaker">
      <header className={styles.header}>
        <span className={styles.brand}>
          <Image src={DEFAULT_BRAND.markSrc} alt="" width={30} height={30} unoptimized />
          {DEFAULT_BRAND.productName}
        </span>
        <button className={styles.skip} type="button" onClick={() => onSkip(game?.domain ?? null)}>
          先不玩了 <X size={14} aria-hidden="true" />
        </button>
      </header>

      <div className={styles.main} role="main" data-stage-content>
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
          <article className={styles.resultCard} aria-label="破冰结果">
            <div className={styles.resultLabel}>
              <span>揭晓</span>
              <span className={styles.guess}>你猜：{game.options[guess]}</span>
            </div>
            <div className={styles.resultLine}>
              <h1
                className={result.length > 12 ? styles.longValue : styles.value}
                ref={heading}
                tabIndex={-1}
                aria-label={`答案是${result}`}
              >
                {result}
              </h1>
              {game.detail && <span className={styles.detail}>{game.detail}</span>}
            </div>
            <p className={styles.explanation}>{game.explanation}</p>
          </article>
        )}
      </div>

      {phase === 'reveal' && (
        <footer className={styles.footer}>
          <div className={styles.next}>
            <button type="button" onClick={onContinue}>
              继续 <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
