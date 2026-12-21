import { z } from 'zod'
import { id } from './activity'
import { sourceLabel } from './bank'

// An exam question comes from a practice exam the learner added to the subject. The teacher
// reads the file and suggests each question with a key; the learner marks their own answer
// against that suggested key, keeping or fixing it first (ADR 0017).
//
// Status is a rule, as it is for bank entries. A `suggested` key is untrusted data: no checker
// may read it, and an exam question is marked only after the learner keeps or fixes its key.
// Exam questions count in a sitting's score and review, never as topic evidence.

export const maxExamQuestions = 300

// How the answer is written: a number or an expression the local checker can compare, or
// working the learner marks themselves against the key.
export const examAnswer = z.enum(['number', 'expression', 'written'])
export type ExamAnswer = z.infer<typeof examAnswer>

// A statistical table the question needs. It stays part of the question so practice keeps
// the same lookup step as the exam.
export const examTable = z.enum(['z', 't', 'chi-square', 'F'])
export type ExamTable = z.infer<typeof examTable>

export const examStem = z.string().trim().min(1).max(2000)
export const examKey = z.string().trim().min(1).max(2000)
export const examNumber = z.string().trim().min(1).max(20)
export const examTopic = z.string().trim().min(1).max(300)

export const examQuestion = z.strictObject({
  id,
  // The practice exam it came from: a file in the subject's sources, and the page if known.
  source: z.strictObject({
    uploadId: id,
    label: sourceLabel,
    page: z.int().positive().max(2000).optional(),
  }),
  // The exam's own number for the question, such as "3b".
  number: examNumber.optional(),
  stem: examStem,
  key: examKey,
  answer: examAnswer,
  table: examTable.optional(),
  // A topic title, the same strings a subject keeps in `topics`.
  topic: examTopic.optional(),
  status: z.enum(['suggested', 'kept']),
  createdAt: z.int().nonnegative(),
  updatedAt: z.int().nonnegative(),
})
export type ExamQuestion = z.infer<typeof examQuestion>

// What the teacher's reply may carry for one question. It has no id, status, source or
// timestamps: those are the app's to assign, never the model's.
export const examQuestionProposal = z.strictObject({
  number: examNumber.optional(),
  page: z.int().positive().max(2000).optional(),
  stem: examStem,
  key: examKey,
  answer: examAnswer,
  table: examTable.optional(),
  topic: examTopic.optional(),
})
export type ExamQuestionProposal = z.infer<typeof examQuestionProposal>

// The whole reply on the practice-exam lane. Anything else in it is refused.
export const examImportReply = z.strictObject({
  questions: z.array(z.unknown()).max(80),
  note: z.string().trim().max(400).optional(),
})
export type ExamImportReply = z.infer<typeof examImportReply>
