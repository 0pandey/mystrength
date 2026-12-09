import type { Language } from '../types';

export const UI_STRINGS = {
  en: {
    navHome: 'Home',
    navProgram: 'Program',
    navProgress: 'Progress',
    navHistory: 'History',
    navMore: 'More',
    todayWorkout: "Today's Training",
    restDayTitle: 'Scheduled Recovery Day',
    startWorkout: 'Start Workout',
    continueWorkout: 'Continue Active Workout',
    customizeToday: 'Customize Today',
    weeklyCompleted: 'This Week',
    bodyWeight: 'Body Weight',
    goalGradual: 'Gradual goal',
    recoveryCheckIn: 'Log Body & Recovery',
    weeklyReport: 'ChatGPT Weekly Report',
    plateOnlyMode: 'Barbell = Combined plates (excl. bar)',
    acceptAllSuitable: 'Accept Suitable Progression',
    offlineReady: 'Offline Ready',
    settings: 'Settings',
    backupRestore: 'Backup & Restore',
    installApp: 'Install App',
    exerciseLibrary: 'Exercise Library',
    personalProfile: 'Personal Profile',
  },
  th: {
    navHome: 'หน้าหลัก',
    navProgram: 'โปรแกรม',
    navProgress: 'พัฒนาการ',
    navHistory: 'ประวัติ',
    navMore: 'เพิ่มเติม',
    todayWorkout: 'ตารางฝึกวันนี้',
    restDayTitle: 'วันพักฟื้นกล้ามเนื้อ',
    startWorkout: 'เริ่มฝึกซ้อม',
    continueWorkout: 'ฝึกต่อจากที่ค้างไว้',
    customizeToday: 'ปรับเฉพาะวันนี้',
    weeklyCompleted: 'สัปดาห์นี้',
    bodyWeight: 'น้ำหนักตัว',
    goalGradual: 'เป้าหมายระยะยาว',
    recoveryCheckIn: 'บันทึกน้ำหนัก & การฟื้นตัว',
    weeklyReport: 'รายงานประจำสัปดาห์ (ChatGPT)',
    plateOnlyMode: 'บาร์เบล = เฉพาะน้ำหนักแผ่นเหล็ก 2 ข้าง (ไม่รวมคาน)',
    acceptAllSuitable: 'ยืนยันการปรับเพิ่มน้ำหนักที่เหมาะสม',
    offlineReady: 'พร้อมใช้งานออฟไลน์',
    settings: 'ตั้งค่า',
    backupRestore: 'สำรองและกู้คืนข้อมูล',
    installApp: 'ติดตั้งแอป',
    exerciseLibrary: 'คลังท่าออกกำลังกาย',
    personalProfile: 'ข้อมูลส่วนตัว',
  },
} as const;

export type TranslationKey = keyof typeof UI_STRINGS.en;

export function tr(lang: Language, key: TranslationKey): string {
  return UI_STRINGS[lang]?.[key] ?? UI_STRINGS.en[key];
}
