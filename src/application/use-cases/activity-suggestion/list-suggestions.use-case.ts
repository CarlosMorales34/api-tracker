import { ActivitySuggestion } from '../../../domain/entities/activity-suggestion.entity';
import { ActivitySuggestionRepository } from '../../../domain/repositories/activity-suggestion.repository';
import { TimeBlock } from '../../../shared/utils/activity-pattern-calculations';
import { DetectActivityPatternsUseCase } from './detect-activity-patterns.use-case';
import { DetectRoutinePatternsUseCase } from './detect-routine-patterns.use-case';

export type ListedSuggestion = ReturnType<ActivitySuggestion['toJSON']> & {
  // Usual blocks of the day after the suggested one (e.g. the afternoon).
  additionalBlocks: TimeBlock[];
};

export class ListSuggestionsUseCase {
  constructor(
    private readonly activitySuggestionRepository: ActivitySuggestionRepository,
    private readonly detectActivityPatternsUseCase: DetectActivityPatternsUseCase,
    private readonly detectRoutinePatternsUseCase: DetectRoutinePatternsUseCase,
  ) {}

  async execute(userId: string): Promise<ListedSuggestion[]> {
    const suggestions = await this.activitySuggestionRepository.findPendingByUser(userId);
    if (suggestions.length === 0) return [];

    // Blocks are derived from the history on read, so they need no column and
    // are never stale. They are an extra: without them the list still works.
    const [activityPatterns, routinePatterns] = await Promise.all([
      this.detectActivityPatternsUseCase.execute(userId),
      this.detectRoutinePatternsUseCase.execute(userId),
    ]).catch(() => [[], []] as const);

    return suggestions.map((suggestion) => {
      const pattern = suggestion.routineId
        ? routinePatterns.find((item) => item.routineId === suggestion.routineId)
        : activityPatterns.find((item) => item.activityId === suggestion.activityId);
      const json = suggestion.toJSON();
      const end = json.suggestedEndTime;
      return {
        ...json,
        additionalBlocks: end ? (pattern?.blocks.slice(1).filter((block) => block.start >= end) ?? []) : [],
      };
    });
  }
}
