import type { LlmMessage } from './llm-message.interface.js';

/** A request for one JSON object from the model. */
export interface LlmJsonRequest {
  /** Chat messages in order, usually one `system` message and one `user` message. */
  readonly messages: readonly LlmMessage[];

  /**
   * Upper limit of output tokens. A longer answer is cut off, and the client reports it as
   * an invalid response (`finish_reason` `length`) rather than parsing partial JSON.
   */
  readonly maxTokens: number;
}
