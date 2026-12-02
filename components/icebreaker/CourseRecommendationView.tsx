'use client';

import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, Library, Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { CourseRecommendations, RecommendedCourse } from '@/lib/icebreaker/recommendations';
import {
  recommendedCourseDestination,
  startRecommendedCourse,
} from '@/lib/icebreaker/recommendation-client';
import styles from './course-recommendations.module.css';

const endpoint = '/api/icebreaker/recommendations';

export function CourseRecommendationView({ onReturnHome }: { onReturnHome: () => Promise<void> }) {
  const router = useRouter();
  const [request, setRequest] = useState({ catalog: false });
  const [courses, setCourses] = useState<RecommendedCourse[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);
  const [failedCourse, setFailedCourse] = useState<string | null>(null);
  const [expandedCourse, setExpandedCourse] = useState<string | null>(null);
  const [homeState, setHomeState] = useState<'idle' | 'returning' | 'failed'>('idle');
  const startRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(endpoint + (request.catalog ? '?catalog=1' : ''), {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Course list unavailable');
        const data: { courses: RecommendedCourse[]; mode?: CourseRecommendations['mode'] } =
          await response.json();
        if (!controller.signal.aborted) {
          setCourses(
            request.catalog ? data.courses : data.courses.slice(0, data.mode === 'matched' ? 1 : 2),
          );
        }
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [request]);

  useEffect(() => () => startRequest.current?.abort(), []);

  function cancelNavigation() {
    startRequest.current?.abort();
    startRequest.current = null;
    setStarting(null);
    setFailedCourse(null);
  }

  function browse(catalog: boolean) {
    cancelNavigation();
    setLoadFailed(false);
    setExpandedCourse(null);
    setCourses(null);
    setRequest({ catalog });
  }

  async function returnHome() {
    if (homeState === 'returning') return;
    cancelNavigation();
    setHomeState('returning');
    try {
      await onReturnHome();
    } catch {
      setHomeState('failed');
    }
  }

  async function start(course: RecommendedCourse) {
    if (startRequest.current) return;
    const controller = new AbortController();
    startRequest.current = controller;
    setStarting(course.id);
    setFailedCourse(null);
    try {
      const result = await startRecommendedCourse(
        course.id,
        request.catalog ? 'catalog' : 'recommendation',
        controller.signal,
      );
      if (!controller.signal.aborted) {
        router.push(recommendedCourseDestination(result));
      }
    } catch {
      if (controller.signal.aborted) return;
      startRequest.current = null;
      setStarting(null);
      setFailedCourse(course.id);
    }
  }

  const title = request.catalog ? '全部课程' : '同桌推荐';
  return (
    <section aria-label={title} className={styles.surface}>
      <div className="mb-6 flex items-center justify-between gap-4 border-b border-border pb-5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"
          >
            {request.catalog ? <Library size={20} /> : <Sparkles size={20} />}
          </span>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        </div>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 shrink-0"
          disabled={homeState === 'returning'}
          onClick={() => void returnHome()}
        >
          {homeState === 'returning'
            ? '正在返回…'
            : homeState === 'failed'
              ? '重试返回首页'
              : '返回首页'}
        </Button>
      </div>
      {homeState === 'failed' && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          返回首页失败，请重试。
        </p>
      )}

      {loadFailed ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 py-5 text-sm text-muted-foreground"
        >
          课程暂时没有加载成功。
          <Button variant="outline" onClick={() => browse(request.catalog)}>
            重新加载
          </Button>
        </div>
      ) : courses === null ? (
        <p role="status" className="py-5 text-sm text-muted-foreground">
          正在加载课程…
        </p>
      ) : courses.length === 0 ? (
        <p role="status" className="py-5 text-sm text-muted-foreground">
          {request.catalog ? '目前还没有可学习的已发布课程。' : '暂时没有可推荐的课程。'}
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {courses.map((course) => {
            const expanded = expandedCourse === course.id;
            const detailId = 'course-detail-' + encodeURIComponent(course.id);
            const catalogAction = course.enrolled ? '继续学习' : '开始学习';
            const action = request.catalog ? catalogAction : '开始';
            const startButton = (
              <Button
                type="button"
                className="min-h-11 shrink-0 self-start rounded-xl px-5 sm:self-center"
                disabled={starting !== null || homeState === 'returning'}
                onClick={() => void start(course)}
              >
                {starting === course.id
                  ? '正在进入…'
                  : failedCourse === course.id
                    ? '重试开始'
                    : action}
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
            );
            return (
              <li key={course.id}>
                <article
                  aria-label={course.name}
                  className="rounded-2xl border border-border bg-card p-5 text-card-foreground sm:p-6"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <BookOpen size={15} aria-hidden="true" />
                        {course.domain && (
                          <span className="min-w-0 [overflow-wrap:anywhere]">{course.domain}</span>
                        )}
                        {!request.catalog && <span>{course.sceneCount} 个学习步骤</span>}
                        {course.enrolled && <span>已在学</span>}
                      </div>
                      <h2 className="text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">
                        {course.name}
                      </h2>
                      {!request.catalog && (
                        <p className="max-w-prose text-sm leading-6 text-secondary-foreground [overflow-wrap:anywhere]">
                          {course.reason}
                        </p>
                      )}
                    </div>
                    {request.catalog ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 shrink-0 self-start rounded-xl sm:self-center"
                        aria-expanded={expanded}
                        aria-controls={detailId}
                        disabled={starting !== null || homeState === 'returning'}
                        onClick={() => setExpandedCourse(expanded ? null : course.id)}
                      >
                        {expanded ? '收起详情' : '查看课程'}{' '}
                        <ChevronDown
                          size={16}
                          className={expanded ? 'rotate-180' : undefined}
                          aria-hidden="true"
                        />
                      </Button>
                    ) : (
                      startButton
                    )}
                  </div>
                  {request.catalog && expanded && (
                    <div
                      id={detailId}
                      role="region"
                      aria-label={`${course.name}课程详情`}
                      className="mt-4 space-y-3 border-t border-border pt-4"
                    >
                      {course.description && (
                        <p className="max-w-prose text-sm leading-6 text-secondary-foreground [overflow-wrap:anywhere]">
                          {course.description}
                        </p>
                      )}
                      <p className="text-sm text-muted-foreground">
                        {course.sceneCount} 个学习步骤
                      </p>
                      {startButton}
                    </div>
                  )}
                  {failedCourse === course.id && (
                    <p role="alert" className="mt-3 text-sm text-destructive">
                      暂时无法进入这门课，请重试。
                    </p>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      )}
      <Button
        type="button"
        variant="ghost"
        className="mt-5 min-h-11 gap-2 text-accent-foreground"
        disabled={homeState === 'returning'}
        onClick={() => browse(!request.catalog)}
      >
        {request.catalog ? (
          <ArrowLeft size={16} aria-hidden="true" />
        ) : (
          <Library size={16} aria-hidden="true" />
        )}
        {request.catalog ? '返回推荐' : '看全部课程'}
      </Button>
    </section>
  );
}
