import { IntentFeedbackDto } from './intent-feedback.dto';
import { ProfileUpdateFeedbackDto } from './profile-update-feedback.dto';
import { ReactionFeedbackDto } from './reaction-feedback.dto';
import { ScoreFeedbackDto } from './score-feedback.dto';
import { SlotFeedbackDto } from './slot-feedback.dto';
import { SuggestionFeedbackDto } from './suggestion-feedback.dto';

export {
  IntentFeedbackDto,
  ProfileUpdateFeedbackDto,
  ReactionFeedbackDto,
  ScoreFeedbackDto,
  SlotFeedbackDto,
  SuggestionFeedbackDto,
};
export { AiFeedbackResponseDto } from './ai-feedback-response.dto';

export type CreateAiFeedbackDto =
  | IntentFeedbackDto
  | ProfileUpdateFeedbackDto
  | SlotFeedbackDto
  | ScoreFeedbackDto
  | SuggestionFeedbackDto
  | ReactionFeedbackDto;
