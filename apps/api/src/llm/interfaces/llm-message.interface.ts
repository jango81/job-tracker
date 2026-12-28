/** One chat message sent to the model. */
export interface LlmMessage {
  /** `system` gives the instructions; `user` carries the input the model works on. */
  readonly role: 'system' | 'user';

  /** Text of the message. The client never logs it. */
  readonly content: string;
}
