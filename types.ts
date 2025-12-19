
export type UserRole = 'admin' | 'student';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  roomId: string | null;
  turnOrder: number;
  photoUrl?: string;
  fcmToken?: string;
  // Bypass Features
  bypassQuota: number;       // Sisa jatah bypass bulan ini
  maxBypassQuota: number;    // Batas maksimal dari admin
  skipCredits: number;       // Jumlah giliran yang akan di-skip di masa depan
  bypassDebt: number;        // Hutang pembelian galon karena pernah bypass
  helpedBy?: {               // Daftar siapa yang pernah membantu bypass
    [uid: string]: {
      name: string;
      count: number;
    }
  };
  lastQuotaReset?: string;   // Format: "YYYY-MM"
}

export interface Room {
  id: string;
  name: string;
  currentTurnIndex: number;
  memberUids: string[];
  lastBypasserUid?: string | null; 
  cycleCount?: number;       // Melacak sudah berapa kali putaran penuh
}

export interface PurchaseHistory {
  id: string;
  buyerUid: string;
  buyerName: string;
  roomId: string;
  roomName: string;
  photoUrls: string[]; // Diubah menjadi array
  timestamp: any;
  cost: number;
  isBypassTask?: boolean; 
  isDebtPayment?: boolean; // Penanda jika ini adalah pembayaran hutang
}
