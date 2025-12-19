
import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase';
import { collection, onSnapshot, doc, updateDoc, deleteDoc, addDoc, setDoc, arrayUnion, arrayRemove, query, where, orderBy } from 'firebase/firestore';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { UserProfile, Room, PurchaseHistory } from '../types';
import Modal from '../components/Modal';
import { useToast } from '../context/ToastContext';

const firebaseConfig = {
  apiKey: "AIzaSyBg4orJChJ8Kz4SKPFcY9aizvCub_ZgZJo",
  authDomain: "splitbillgalonschedule.firebaseapp.com",
  projectId: "splitbillgalonschedule",
  storageBucket: "splitbillgalonschedule.firebasestorage.app",
  messagingSenderId: "790325290130",
  appId: "1:790325290130:web:d79d0f39bdff31bec8b24b",
};

const AdminDashboard: React.FC = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'users' | 'rooms'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [purchases, setPurchases] = useState<PurchaseHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [modalMode, setModalMode] = useState<'detail' | 'edit' | 'delete' | 'create-room' | 'room-detail' | 'create-user' | null>(null);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  
  const [previewPhotos, setPreviewPhotos] = useState<string[] | null>(null);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);

  const [userFormData, setUserFormData] = useState({
    displayName: '', email: '', password: '', maxBypassQuota: 3, skipCredits: 0, bypassDebt: 0, turnOrder: 0, role: 'student' as 'admin' | 'student', roomId: '' as string | null
  });
  const [roomFormData, setRoomFormData] = useState({ name: '' });
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    const unsubUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
      setUsers(snapshot.docs.map(d => ({ ...d.data(), uid: d.id } as UserProfile)));
      setLoading(false);
    });
    const unsubRooms = onSnapshot(collection(db, 'rooms'), (snapshot) => {
      setRooms(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as Room)));
    });
    const unsubPurchases = onSnapshot(query(collection(db, 'purchases'), orderBy('timestamp', 'desc')), (snapshot) => {
      setPurchases(snapshot.docs.map(d => {
        const data = d.data();
        let photoUrls = data.photoUrls;
        if (!Array.isArray(photoUrls)) {
          photoUrls = data.photoUrl ? [data.photoUrl] : [];
        }
        return { ...data, id: d.id, photoUrls } as PurchaseHistory;
      }));
    });
    return () => { unsubUsers(); unsubRooms(); unsubPurchases(); };
  }, []);

  const formatDate = (ts: any) => {
    if (!ts) return 'Baru saja';
    const date = ts.toDate ? ts.toDate() : new Date(ts.seconds * 1000);
    return date.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };

  const openUserAction = (user: UserProfile, mode: 'detail' | 'edit' | 'delete') => {
    setSelectedUser(user);
    setModalMode(mode);
    if (mode === 'edit') {
      setUserFormData({
        displayName: user.displayName, email: user.email, password: '', maxBypassQuota: user.maxBypassQuota || 3, skipCredits: user.skipCredits || 0, bypassDebt: user.bypassDebt || 0, turnOrder: user.turnOrder || 0, role: user.role, roomId: user.roomId || ''
      });
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    let secondaryApp;
    try {
      secondaryApp = initializeApp(firebaseConfig, "SecondaryApp");
      const secondaryAuth = getAuth(secondaryApp);
      const userCredential = await createUserWithEmailAndPassword(secondaryAuth, userFormData.email.trim(), userFormData.password);
      const newUser = userCredential.user;
      await updateProfile(newUser, { displayName: userFormData.displayName });
      const profile: UserProfile = {
        uid: newUser.uid, email: userFormData.email.trim(), displayName: userFormData.displayName, role: userFormData.role, roomId: userFormData.roomId || null, turnOrder: userFormData.turnOrder, bypassQuota: userFormData.maxBypassQuota, maxBypassQuota: userFormData.maxBypassQuota, skipCredits: userFormData.skipCredits, bypassDebt: 0, lastQuotaReset: `${new Date().getFullYear()}-${new Date().getMonth() + 1}`
      };
      await setDoc(doc(db, 'users', newUser.uid), profile);
      if (userFormData.roomId) {
        await updateDoc(doc(db, 'rooms', userFormData.roomId), { memberUids: arrayUnion(newUser.uid) });
      }
      setModalMode(null);
      showToast('Siswa berhasil ditambahkan');
    } catch (err: any) { showToast(err.message, 'error'); } 
    finally { if (secondaryApp) await deleteApp(secondaryApp); setActionLoading(false); }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setActionLoading(true);
    try {
      const oldRoomId = selectedUser.roomId;
      const newRoomId = userFormData.roomId === "" ? null : userFormData.roomId;
      await updateDoc(doc(db, 'users', selectedUser.uid), {
        displayName: userFormData.displayName, maxBypassQuota: userFormData.maxBypassQuota, skipCredits: userFormData.skipCredits, bypassDebt: userFormData.bypassDebt, turnOrder: userFormData.turnOrder, role: userFormData.role, roomId: newRoomId
      });
      if (oldRoomId !== newRoomId) {
        if (oldRoomId) await updateDoc(doc(db, 'rooms', oldRoomId), { memberUids: arrayRemove(selectedUser.uid) });
        if (newRoomId) await updateDoc(doc(db, 'rooms', newRoomId), { memberUids: arrayUnion(selectedUser.uid) });
      }
      setModalMode(null);
      showToast('Profil berhasil diperbarui');
    } catch (err: any) { showToast(err.message, 'error'); } 
    finally { setActionLoading(false); }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await addDoc(collection(db, 'rooms'), { name: roomFormData.name, currentTurnIndex: 0, memberUids: [], lastBypasserUid: null, cycleCount: 0 });
      setModalMode(null);
      setRoomFormData({ name: '' });
      showToast('Kamar berhasil dibuat');
    } catch (err: any) { showToast(err.message, 'error'); } 
    finally { setActionLoading(false); }
  };

  const openRoomAction = (room: Room, mode: 'room-detail') => {
    setSelectedRoom(room);
    setModalMode(mode);
  };

  const getRoomMembers = (memberUids: string[] = []) => users.filter(u => memberUids.includes(u.uid)).sort((a, b) => (a.turnOrder || 0) - (b.turnOrder || 0));
  const getRoomPurchases = (roomId: string) => purchases.filter(p => p.roomId === roomId);

  const buttonStyle = "w-full bg-slate-900 hover:bg-black text-white py-5 rounded-2xl font-black text-lg transition-all shadow-xl disabled:opacity-50 active:scale-95";

  if (loading) return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center">
      <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Sinkronisasi Database...</p>
    </div>
  );

  return (
    <div className="space-y-8 animate-slide-up pb-20">
      <div className="bg-slate-900 rounded-[2.5rem] p-8 md:p-12 text-white relative overflow-hidden shadow-2xl">
        <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl translate-x-1/2 -translate-y-1/2"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <h1 className="text-3xl md:text-5xl font-black tracking-tighter text-white">Control Center</h1>
            <p className="text-blue-400 font-bold uppercase tracking-[0.3em] text-[10px]">Administrator Workspace</p>
          </div>
          <div className="flex bg-white/10 p-1 rounded-2xl backdrop-blur-md border border-white/10">
            <button onClick={() => setActiveTab('users')} className={`px-6 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${activeTab === 'users' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-400 hover:text-white'}`}>Siswa</button>
            <button onClick={() => setActiveTab('rooms')} className={`px-6 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${activeTab === 'rooms' ? 'bg-white text-slate-900 shadow-lg' : 'text-slate-400 hover:text-white'}`}>Kamar</button>
          </div>
        </div>
      </div>

      <div className="max-w-full mx-auto">
        {activeTab === 'users' ? (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-center gap-4 px-4">
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">Database Siswa</h2>
              <button onClick={() => setModalMode('create-user')} className="w-full md:w-auto bg-slate-900 text-white px-8 py-4 rounded-2xl font-black text-[11px] uppercase tracking-widest shadow-xl hover:bg-black transition-all">+ Siswa Baru</button>
            </div>
            <div className="bg-white rounded-[2rem] shadow-sm border border-slate-100 overflow-hidden">
               <div className="overflow-x-auto">
                 <table className="w-full text-left border-collapse">
                   <thead>
                     <tr className="bg-slate-50/80">
                       <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Identitas</th>
                       <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Aksi</th>
                     </tr>
                   </thead>
                   <tbody>
                     {users.filter(u => u.displayName.toLowerCase().includes(searchQuery.toLowerCase())).map(u => (
                       <tr key={u.uid} className="hover:bg-blue-50/30">
                         <td className="px-8 py-5">
                           <p className="font-black text-slate-900">{u.displayName}</p>
                           <p className="text-[10px] text-slate-400">{u.email}</p>
                         </td>
                         <td className="px-8 py-5 text-right">
                           <button onClick={() => openUserAction(u, 'edit')} className="p-2 text-slate-400 hover:text-blue-600"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg></button>
                         </td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
               </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {rooms.map(r => (
              <div key={r.id} className="bg-white rounded-[2.5rem] p-8 border border-slate-100 shadow-sm group hover:shadow-xl transition-all">
                <h3 className="text-2xl font-black text-slate-900">{r.name}</h3>
                <p className="text-[10px] text-slate-400 font-black mb-6">{r.memberUids?.length || 0} Penghuni</p>
                <button onClick={() => openRoomAction(r, 'room-detail')} className="w-full py-2 bg-slate-900 text-white rounded-xl text-[10px] font-black">LIHAT DETAIL</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal isOpen={modalMode === 'detail'} onClose={() => setModalMode(null)} title="Informasi Lengkap">
        {selectedUser && (
          <div className="space-y-8">
            <div className="flex flex-col items-center text-center">
              <div className="h-24 w-24 rounded-[2rem] bg-slate-100 flex items-center justify-center overflow-hidden border-2 border-slate-50 mb-4">
                {selectedUser.photoUrl ? <img src={selectedUser.photoUrl} className="w-full h-full object-cover" /> : <span className="text-3xl font-black text-slate-300">{selectedUser.displayName?.charAt(0) || '?'}</span>}
              </div>
              <h3 className="text-2xl font-black text-slate-900">{selectedUser.displayName}</h3>
            </div>
            <button onClick={() => setModalMode(null)} className={buttonStyle}>TUTUP DETAIL</button>
          </div>
        )}
      </Modal>

      <Modal isOpen={modalMode === 'room-detail'} onClose={() => setModalMode(null)} title="Detail Kamar">
        {selectedRoom && (
          <div className="space-y-8">
            <div className="space-y-4">
              <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Riwayat Pembelian</h4>
              <div className="space-y-4">
                {getRoomPurchases(selectedRoom.id).map(p => (
                  <div key={p.id} className="bg-slate-50 p-4 rounded-3xl border border-slate-100 flex items-center gap-4">
                    <div 
                      onClick={() => { if (p.photoUrls?.length > 0) { setPreviewPhotos(p.photoUrls); setActivePreviewIdx(0); } }}
                      className="h-16 w-16 rounded-2xl bg-slate-200 overflow-hidden cursor-zoom-in relative shrink-0"
                    >
                      {p.photoUrls && p.photoUrls.length > 0 ? (
                        <img src={p.photoUrls[0]} className="w-full h-full object-cover" />
                      ) : (
                         <div className="w-full h-full flex items-center justify-center bg-slate-100">
                           <svg className="w-5 h-5 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2-2v12a2 2 0 002 2z" /></svg>
                         </div>
                      )}
                      {p.photoUrls && p.photoUrls.length > 1 && <span className="absolute bottom-1 right-1 bg-black/50 text-white text-[8px] font-black px-1 rounded">+{p.photoUrls.length - 1}</span>}
                    </div>
                    <div className="flex-1">
                      <p className="font-black text-slate-900 text-sm">{p.buyerName}</p>
                      <p className="text-[9px] font-bold text-blue-600">Rp {p.cost.toLocaleString()}</p>
                      <p className="text-[8px] text-slate-400">{formatDate(p.timestamp)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Image Viewer Portaled Modal for Admin */}
      <Modal 
        isOpen={previewPhotos !== null} 
        onClose={() => setPreviewPhotos(null)} 
        title="Pelihat Bukti"
        maxWidth="max-w-4xl"
      >
        {previewPhotos && previewPhotos.length > 0 && (
          <div className="space-y-8">
            <div className="relative flex items-center justify-center group">
              <img src={previewPhotos[activePreviewIdx]} className="max-w-full max-h-[60vh] object-contain rounded-2xl shadow-xl border-4 border-slate-50" alt="Bukti Admin" />
              {previewPhotos.length > 1 && (
                <div className="flex gap-4 mt-6">
                  {previewPhotos.map((_, i) => (
                    <button key={i} onClick={() => setActivePreviewIdx(i)} className={`w-3 h-3 rounded-full transition-all ${i === activePreviewIdx ? 'bg-blue-600 scale-125' : 'bg-slate-200'}`}></button>
                  ))}
                </div>
              )}
            </div>
            <button 
              onClick={() => setPreviewPhotos(null)} 
              className="w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-black transition-all"
            >
              Tutup Gambar
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default AdminDashboard;
