/**
 * Hiring stage of a job application; one kanban column per value. Declared in board
 * order, left to right. Stored as the PostgreSQL enum `application_status`.
 */
export enum ApplicationStatus {
  WISHLIST = 'wishlist',
  APPLIED = 'applied',
  SCREENING = 'screening',
  INTERVIEW = 'interview',
  OFFER = 'offer',
  REJECTED = 'rejected',
}
