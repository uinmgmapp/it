import { lang } from './shared/i18n';

const en = {
  title: 'IT', dashboard: 'Dashboard', work: 'My work', requests: 'Access requests', access: 'Who has access', systems: 'Systems',
  newRequest: 'Request access', removeAccess: 'Ask to remove', save: 'Save', saved: 'Saved', close: 'Close', cancel: 'Cancel',
  system: 'System', person: 'For', me: 'Me', level: 'Access level', reason: 'Why it is needed', neededBy: 'Needed by', note: 'Note',
  approve: 'Approve', reject: 'Reject', grant: 'Mark as granted', doRemove: 'Mark as removed', sent: 'Request sent.',
  st_supervisor: 'Waiting for supervisor', st_owner: 'Waiting for system owner', st_it: 'Waiting for IT', st_granted: 'Granted',
  st_removed: 'Removed', st_rejected: 'Rejected', st_cancelled: 'Cancelled',
  k_grant: 'Access', k_remove: 'Removal',
  waitingYou: 'Waiting for you', yourRequests: 'Your requests', allOpen: 'Open requests', recent: 'Recently closed', nothing: 'Nothing here yet.',
  allClear: 'Nothing is waiting for you.', owner: 'Owner', noOwner: 'No owner set', requestedBy: 'Asked by', when: 'When', steps: 'Steps',
  supStep: 'Supervisor', ownerStep: 'System owner', itStep: 'IT', since: 'Since', grantedBy: 'Granted by', search: 'Search person or system',
  noSystems: 'No systems yet. IT adds them in the Assets platform under "Applications and data", with the owner as Responsible.',
  openAssets: 'Open Assets', recordExisting: 'Record existing access', recordHelp: 'Use this to record access people already have, so reviews and leavers start from the real picture.',
  mfa: 'Approvals need two-step sign-in.', leftCo: 'Left the company', kpiOpen: 'Open requests', kpiYou: 'Waiting for you', kpiAccess: 'Live access',
  kpiLeavers: 'Leavers still with access', flowHelp: 'Requests go to the supervisor, then the system owner, then IT. Nobody approves their own access.',
  cancelReq: 'Cancel request', yourAccess: 'Your access', levelHelp: 'For example User, Read only or Admin.',
};
type Dict = typeof en;
const th: Dict = {
  title: 'ไอที', dashboard: 'แดชบอร์ด', work: 'งานของฉัน', requests: 'คำขอสิทธิ์', access: 'ผู้มีสิทธิ์', systems: 'ระบบ',
  newRequest: 'ขอสิทธิ์', removeAccess: 'ขอยกเลิกสิทธิ์', save: 'บันทึก', saved: 'บันทึกแล้ว', close: 'ปิด', cancel: 'ยกเลิก',
  system: 'ระบบ', person: 'สำหรับ', me: 'ตัวฉัน', level: 'ระดับสิทธิ์', reason: 'เหตุผลที่ต้องใช้', neededBy: 'ต้องการภายใน', note: 'หมายเหตุ',
  approve: 'อนุมัติ', reject: 'ไม่อนุมัติ', grant: 'บันทึกว่าให้สิทธิ์แล้ว', doRemove: 'บันทึกว่ายกเลิกแล้ว', sent: 'ส่งคำขอแล้ว',
  st_supervisor: 'รอหัวหน้า', st_owner: 'รอเจ้าของระบบ', st_it: 'รอไอที', st_granted: 'ให้สิทธิ์แล้ว',
  st_removed: 'ยกเลิกสิทธิ์แล้ว', st_rejected: 'ไม่อนุมัติ', st_cancelled: 'ยกเลิกคำขอ',
  k_grant: 'ขอสิทธิ์', k_remove: 'ยกเลิกสิทธิ์',
  waitingYou: 'รอคุณ', yourRequests: 'คำขอของคุณ', allOpen: 'คำขอที่เปิดอยู่', recent: 'ปิดล่าสุด', nothing: 'ยังไม่มีข้อมูล',
  allClear: 'ไม่มีงานรอคุณ', owner: 'เจ้าของ', noOwner: 'ยังไม่กำหนดเจ้าของ', requestedBy: 'ผู้ขอ', when: 'เมื่อ', steps: 'ขั้นตอน',
  supStep: 'หัวหน้า', ownerStep: 'เจ้าของระบบ', itStep: 'ไอที', since: 'ตั้งแต่', grantedBy: 'ผู้ให้สิทธิ์', search: 'ค้นหาบุคคลหรือระบบ',
  noSystems: 'ยังไม่มีระบบ ไอทีเพิ่มได้ในระบบทรัพย์สิน กลุ่ม "Applications and data" โดยใส่เจ้าของเป็นผู้รับผิดชอบ',
  openAssets: 'เปิดระบบทรัพย์สิน', recordExisting: 'บันทึกสิทธิ์ที่มีอยู่', recordHelp: 'ใช้บันทึกสิทธิ์ที่แต่ละคนมีอยู่แล้ว เพื่อให้การทบทวนและการออกจากงานเริ่มจากข้อมูลจริง',
  mfa: 'การอนุมัติต้องยืนยันตัวตนสองขั้นตอน', leftCo: 'ลาออกแล้ว', kpiOpen: 'คำขอที่เปิดอยู่', kpiYou: 'รอคุณ', kpiAccess: 'สิทธิ์ที่ใช้งาน',
  kpiLeavers: 'ผู้ลาออกที่ยังมีสิทธิ์', flowHelp: 'คำขอส่งถึงหัวหน้า เจ้าของระบบ แล้วไอที ไม่มีใครอนุมัติสิทธิ์ของตนเองได้',
  cancelReq: 'ยกเลิกคำขอ', yourAccess: 'สิทธิ์ของคุณ', levelHelp: 'เช่น ผู้ใช้ อ่านอย่างเดียว หรือผู้ดูแล',
};
export type TKey = keyof Dict;
export const tx = (k: TKey) => (lang === 'th' ? th : en)[k];
