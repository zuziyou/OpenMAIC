'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Minus, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { IcebreakerProfile } from '@/lib/icebreaker/types';
import { games } from './games';
import styles from './icebreaker.module.css';

const goals = ['课程要求', '工作要用', '想换方向', '就是好奇', '自己写'];
const domains = games.map((game) => game.domain);
const questions = ['来这儿主要为什么？', '平时爱看哪类？', '怎么称呼你？'];
const steps = ['学习目标', '兴趣方向', '称呼'];

export function LearnerProfile({
  initialInterest,
  saving,
  onSave,
}: {
  initialInterest: string | null;
  saving: boolean;
  onSave: (profile: IcebreakerProfile) => void;
}) {
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState('');
  const [customGoal, setCustomGoal] = useState('');
  const [interest, setInterest] = useState(initialInterest);
  const [nickname, setNickname] = useState('');
  const [replies, setReplies] = useState<(string | null)[]>([]);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const customRef = useRef<HTMLInputElement>(null);
  const choices =
    step === 0
      ? goals
      : initialInterest && !domains.includes(initialInterest)
        ? [...domains, initialInterest]
        : domains;
  const active = step === 0 ? goal : interest;
  const goalText = goal === '自己写' ? customGoal.trim() : goal;
  const needsAnswer = (step === 0 && !goalText) || (step === 2 && !nickname.trim());

  useEffect(() => {
    questionRef.current?.focus({ preventScroll: true });
    if (step > 0) questionRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [step]);

  useEffect(() => {
    if (step === 0 && goal === '自己写') customRef.current?.focus();
  }, [goal, step]);

  function advance(skip: boolean) {
    if (saving || (!skip && needsAnswer)) return;
    if (step === 0 && skip) setGoal('');
    if (step < 2) {
      if (step === 1 && skip) setInterest(initialInterest);
      setReplies([...replies, skip ? null : step === 0 ? goalText : (interest ?? '')]);
      return setStep(step + 1);
    }
    onSave({
      type: 'profile',
      // Skipping a question leaves a goal edited in the homepage settings intact.
      goal: goalText || undefined,
      interestDomain: interest,
      nickname: skip ? null : nickname.trim() || null,
    });
  }

  return (
    <>
      <nav aria-label="建档进度" className={styles.profileProgress}>
        <div className={styles.progressTitle}>
          <h2>三句建档</h2>
          <span className={styles.step}>{step + 1} / 3</span>
        </div>
        <ol>
          {steps.map((label, index) => {
            const done = index < step;
            return (
              <li
                key={label}
                aria-current={index === step ? 'step' : undefined}
                data-done={done || undefined}
              >
                <span aria-hidden="true" className={styles.stepMark}>
                  {done ? (
                    replies[index] !== null ? (
                      <Check size={15} />
                    ) : (
                      <Minus size={14} />
                    )
                  ) : (
                    index + 1
                  )}
                </span>
                <span className={styles.stepText}>
                  <strong>{label}</strong>
                  {done && (
                    <small>{replies[index] === null ? '已跳过' : replies[index] || '未选择'}</small>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </nav>
      <form
        aria-label="三句建档"
        className={styles.dialogue}
        onSubmit={(event) => {
          event.preventDefault();
          advance(false);
        }}
      >
        {replies.map(
          (answer, index) =>
            answer && (
              <div className={styles.exchange} key={questions[index]}>
                <span>{questions[index]}</span>
                <p>{answer}</p>
              </div>
            ),
        )}
        <div className={styles.threadHeader}>
          <span className={styles.avatar} aria-hidden="true">
            <Sparkles size={18} />
          </span>
          <span>同桌 · 认识一下</span>
        </div>
        <h2 className={styles.activeQuestion} ref={questionRef} tabIndex={-1}>
          {questions[step]}
        </h2>
        <div className={styles.response}>
          {step < 2 && (
            <div className={styles.choices}>
              {choices.map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  aria-pressed={active === choice}
                  variant="outline"
                  className={styles.chip}
                  onClick={() =>
                    step === 0 ? setGoal(choice) : setInterest(interest === choice ? null : choice)
                  }
                >
                  {choice}
                  {active === choice && <Check size={15} aria-hidden="true" />}
                </Button>
              ))}
              {step === 1 && interest && (
                <button
                  type="button"
                  className={styles.clearChoice}
                  onClick={() => setInterest(null)}
                >
                  清空选择
                </button>
              )}
            </div>
          )}
          {((step === 0 && goal === '自己写') || step === 2) && (
            <Input
              key={step}
              ref={step === 0 ? customRef : undefined}
              enterKeyHint={step === 2 ? 'done' : 'next'}
              aria-label={step === 2 ? '称呼' : '自己的学习目标'}
              placeholder={step === 2 ? '你的称呼' : '写下你的学习目标'}
              maxLength={step === 2 ? 80 : 300}
              value={step === 2 ? nickname : customGoal}
              onChange={(event) =>
                step === 2 ? setNickname(event.target.value) : setCustomGoal(event.target.value)
              }
              className={styles.replyInput}
            />
          )}
          <div className={styles.responseActions}>
            <Button type="submit" disabled={saving || needsAnswer} className={styles.sendReply}>
              {saving ? '正在保存…' : step === 2 ? '完成建档' : '下一句'}
              {!saving && <ArrowRight aria-hidden="true" />}
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => advance(true)}
              variant="ghost"
              className={styles.skipReply}
            >
              跳过这句
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}
