export interface RecommendedCourse {
  id: string;
  name: string;
  description: string | null;
  domain: string | null;
  firstSceneId: string;
  sceneCount: number;
  reason: string;
  enrolled: boolean;
}

export interface CourseRecommendations {
  mode: 'matched' | 'goals' | 'empty';
  courses: RecommendedCourse[];
}

export type CourseStartSource = 'recommendation' | 'course-link' | 'catalog';

export interface CourseStart {
  courseId: string;
  firstSceneId: string;
  newlyEnrolled: boolean;
}
