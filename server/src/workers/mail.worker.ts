import { QUEUES, type MailJob } from '../configs/queue.config.js';
import { sendMail } from '../service/mail.service.js';
import { createWorker } from './create-worker.js';

export function startMailWorker() {
  return createWorker<MailJob>(QUEUES.mail, 5, (job) => sendMail(job.data));
}
