
import React, { useState, useEffect } from 'react';
import { db } from '../firebase';
import { doc, onSnapshot, updateDoc, collection, addDoc, serverTimestamp, query, where, orderBy, increment } from 'firebase/firestore';
import { UserProfile, Room, PurchaseHistory } from '../types';
import Modal from '../components/Modal';
import { useToast } from '../context/ToastContext';

interface StudentDashboardProps {
  user: UserProfile;
}

const StudentDashboard: React.FC<StudentDashboardProps> = ({ user }) => {
  const { showToast } = useToast();
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [history, setHistory] = useState<PurchaseHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [purchaseCost, setPurchaseCost] = useState<number>(20000);
  
  const [viewingImages, setViewingImages] = useState<string[] | null>(null);
  const [activeViewIdx, setActiveViewIdx] = useState(0);

  const [isBypassModalOpen, setIsBypassModalOpen] = useState(false);
  const [bypassing, setBypassing] = useState(false);

  const formatDate = (ts: any) => {
    if (!ts) return 'Baru saja';
    const date = ts.toDate ? ts.toDate() : new Date(ts.seconds * 1000);
    return date.toLocaleString('id-ID', { 
      day: 'numeric', 
      month: 'short', 
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  useEffect(() => {
    if (!user.roomId) {
      setLoading(false);
      return;
    }

    const unsubRoom = onSnapshot(doc(db, 'rooms', user.roomId), (snapshot) => {
      if (!snapshot.exists()) return;
      setRoom({ ...snapshot.data(), id: snapshot.id } as Room);
    });

    const qMembers = query(collection(db, 'users'), where('roomId', '==', user.roomId));
    const unsubMembers = onSnapshot(qMembers, (snapshot) => {
      const membersData = snapshot.docs.map(d => ({ ...d.data(), uid: d.id } as UserProfile));
      const sortedMembers = membersData.sort((a, b) => (a.turnOrder || 0) - (b.turnOrder || 0));
      setMembers(sortedMembers);
      setLoading(false);
    });

    const qHistory = query(
      collection(db, 'purchases'),
      where('roomId', '==', user.roomId),
      orderBy('timestamp', 'desc')
    );
    const unsubHistory = onSnapshot(qHistory, (snapshot) => {
      setHistory(snapshot.docs.map(d => {
        const data = d.data();
        let photoUrls = data.photoUrls;
        if (!Array.isArray(photoUrls)) {
          photoUrls = data.photoUrl ? [data.photoUrl] : [];
        }
        return { ...data, id: d.id, photoUrls } as PurchaseHistory;
      }));
    });

    return () => {
      unsubRoom();
      unsubMembers();
      unsubHistory();
    };
  }, [user.roomId]);

  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_SIZE = 800; 
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > MAX_SIZE) { height *= MAX_SIZE / width; width = MAX_SIZE; }
          } else {
            if (height > MAX_SIZE) { width *= MAX_SIZE / height; height = MAX_SIZE; }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.6));
          }
        };
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsCompressing(true);
    const newPhotos: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const compressed = await compressImage(files[i]);
      newPhotos.push(compressed);
    }
    setSelectedPhotos(prev => [...prev, ...newPhotos]);
    setIsCompressing(false);
  };

  const removePhoto = (index: number) => {
    setSelectedPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const handleUploadProof = async () => {
    if (selectedPhotos.length === 0 || !room || members.length === 0) return;
    
    setUploading(true);
    try {
      const activeIdx = room.currentTurnIndex;
      const currentBuyer = members[activeIdx];
      const isPayingDebt = (currentBuyer.bypassDebt || 0) > 0;

      const purchaseData = {
        buyerUid: currentBuyer.uid,
        buyerName: currentBuyer.displayName,
        roomId: room.id,
        roomName: room.name,
        photoUrls: selectedPhotos, 
        timestamp: serverTimestamp(),
        cost: purchaseCost,
        isBypassTask: !!room.lastBypasserUid,
        isDebtPayment: isPayingDebt
      };

      await addDoc(collection(db, 'purchases'), purchaseData);

      if (isPayingDebt) {
        await updateDoc(doc(db, 'users', currentBuyer.uid), {
          bypassDebt: increment(-1)
        });
        showToast('Hutang galon Anda telah dibayar!');
      } else {
        let nextIndex;
        let isCycleCompleted = false;

        if (room.lastBypasserUid) {
          const bypasserIdx = members.findIndex(m => m.uid === room.lastBypasserUid);
          nextIndex = (bypasserIdx + 1) % members.length;
          isCycleCompleted = bypasserIdx === members.length - 1;
          
          const roomUpdate: any = {
            lastBypasserUid: null, 
            currentTurnIndex: nextIndex
          };
          if (isCycleCompleted) roomUpdate.cycleCount = increment(1);
          await updateDoc(doc(db, 'rooms', room.id), roomUpdate);
        } else {
          nextIndex = (activeIdx + 1) % members.length;
          isCycleCompleted = activeIdx === members.length - 1;
          const roomUpdate: any = {
            currentTurnIndex: nextIndex
          };
          if (isCycleCompleted) roomUpdate.cycleCount = increment(1);
          await updateDoc(doc(db, 'rooms', room.id), roomUpdate);
        }
        
        showToast(isCycleCompleted ? 'Siklus jadwal selesai!' : `Berhasil! Selanjutnya: ${members[nextIndex].displayName}`);
      }

      setSelectedPhotos([]);
      setPurchaseCost(20000);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleBypassTurn = async (substituteUid: string) => {
    if (!room || members.length === 0) return;
    setBypassing(true);
    try {
      const substituteIndex = members.findIndex(m => m.uid === substituteUid);
      const substitute = members[substituteIndex];
      if (!substitute) throw new Error("Pengganti tidak ditemukan");

      await updateDoc(doc(db, 'rooms', room.id), {
        currentTurnIndex: substituteIndex,
        lastBypasserUid: user.uid
      });

      await updateDoc(doc(db, 'users', user.uid), {
        bypassQuota: increment(-1),
        bypassDebt: increment(1)
      });

      const helperUpdate: any = { skipCredits: increment(1) };
      helperUpdate[`helpedBy.${user.uid}`] = {
        name: user.displayName,
        count: (substitute.helpedBy?.[user.uid]?.count || 0) + 1
      };
      await updateDoc(doc(db, 'users', substituteUid), helperUpdate);

      showToast('Bypass berhasil!', 'info');
      setIsBypassModalOpen(false);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBypassing(false);
    }
  };

  const openImageViewer = (urls: string[]) => {
    if (!urls || urls.length === 0) return;
    setViewingImages(urls);
    setActiveViewIdx(0);
  };

  const activeMember = members[room?.currentTurnIndex || 0];
  const isMyTurn = activeMember?.uid === user.uid;
  const currentUserData = members.find(m => m.uid === user.uid);
  const isCurrentInDebt = (activeMember?.bypassDebt || 0) > 0;

  if (loading) return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-4">
      <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      <p className="text-slate-400 font-black text-[10px] uppercase tracking-widest">Sinkronisasi Real-time...</p>
    </div>
  );

  return (
    <div className="space-y-6 md:space-y-10 max-w-6xl mx-auto pb-20 px-4 animate-slide-up">
      {/* Header Room Info */}
      <div className="bg-white rounded-[2rem] md:rounded-[3rem] p-8 md:p-12 shadow-xl shadow-blue-900/5 border border-white flex flex-col md:flex-row items-center justify-between gap-8 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/5 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl"></div>
        <div className="space-y-2 text-center md:text-left relative z-10">
          <h1 className="text-4xl md:text-6xl font-black text-slate-900 tracking-tighter">{room?.name || "Kamar Galon"}</h1>
          <p className="text-slate-400 font-bold uppercase tracking-widest text-[9px] md:text-[10px]">Status Siklus Pembelian</p>
        </div>
        
        <div className="flex items-center justify-center relative z-10">
          <div className="text-center md:text-right">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Status Anda</p>
            <div className="flex items-center justify-center md:justify-end space-x-6 md:space-x-8">
              <div className="flex flex-col items-center">
                <span className="text-2xl md:text-3xl font-black text-blue-600">{currentUserData?.bypassQuota || 0}</span>
                <span className="text-[8px] font-bold text-slate-300 uppercase tracking-wider">Kuota Bp</span>
              </div>
              <div className="w-px h-10 bg-slate-100"></div>
              <div className="flex flex-col items-center">
                <span className="text-2xl md:text-3xl font-black text-indigo-600">{currentUserData?.skipCredits || 0}</span>
                <span className="text-[8px] font-bold text-slate-300 uppercase tracking-wider">Skip</span>
              </div>
              <div className="w-px h-10 bg-slate-100"></div>
              <div className="flex flex-col items-center">
                <span className={`text-2xl md:text-3xl font-black ${currentUserData?.bypassDebt ? 'text-red-500' : 'text-slate-200'}`}>{currentUserData?.bypassDebt || 0}</span>
                <span className="text-[8px] font-bold text-slate-300 uppercase tracking-wider">Utang</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-8">
          <div className="bg-white rounded-[2.5rem] p-1 shadow-sm border border-slate-100 overflow-hidden">
            <div className={`p-8 md:p-12 rounded-[2.2rem] transition-all duration-500 ${isMyTurn ? 'bg-blue-600 text-white shadow-2xl shadow-blue-200' : 'bg-white text-slate-900'}`}>
              <div className="flex items-center space-x-6">
                <div className={`h-24 w-24 md:h-32 md:w-32 rounded-[2.2rem] flex items-center justify-center font-black text-3xl md:text-5xl shadow-lg border-2 overflow-hidden transition-all ${isMyTurn ? 'bg-white text-blue-600 scale-105 border-white/40' : 'bg-slate-50 text-slate-300 border-slate-100'}`}>
                  {activeMember?.photoUrl ? <img src={activeMember.photoUrl} className="w-full h-full object-cover" /> : activeMember?.displayName?.charAt(0) || '?'}
                </div>
                <div className="flex-1">
                  <h4 className={`text-[10px] font-black uppercase tracking-widest ${isMyTurn ? 'text-blue-100' : 'text-slate-400'}`}>Antrean Aktif</h4>
                  <p className="text-3xl md:text-5xl font-black tracking-tighter mt-1">{activeMember?.displayName || '...'}</p>
                  {isCurrentInDebt && (
                    <div className="mt-3 px-3 py-1 bg-red-500 text-white inline-block rounded-lg text-[9px] font-black uppercase tracking-widest animate-pulse">Sedang Membayar Utang</div>
                  )}
                  {isMyTurn && (
                    <div className="flex flex-wrap gap-3 mt-5">
                      {(currentUserData?.bypassQuota || 0) > 0 && !room?.lastBypasserUid && !isCurrentInDebt && (
                        <button onClick={() => setIsBypassModalOpen(true)} className="px-5 py-2 bg-amber-400 text-amber-900 rounded-full font-black text-[10px] uppercase tracking-widest shadow-xl hover:bg-amber-300 transition-all">Bypass ke Teman</button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {isMyTurn && (
              <div className="p-8 md:p-12 space-y-8 animate-in slide-in-from-bottom-4 duration-700">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-4">
                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Harga Beli (Rp)</label>
                    <input 
                      type="number" 
                      value={purchaseCost} 
                      onChange={(e) => setPurchaseCost(Number(e.target.value))} 
                      className="w-full h-[72px] px-6 bg-slate-50 border border-slate-100 rounded-[1.5rem] focus:ring-4 focus:ring-blue-600/5 focus:border-blue-600 outline-none transition-all font-black text-slate-900 text-xl" 
                    />
                  </div>
                  <div className="space-y-4">
                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Unggah Bukti (Bisa lebih dari 1)</label>
                    <div className="relative h-[72px] bg-slate-50 border-2 border-dashed border-slate-200 rounded-[1.5rem] flex items-center justify-center hover:bg-blue-50 transition-all cursor-pointer group overflow-hidden">
                      <input type="file" multiple className="absolute inset-0 opacity-0 cursor-pointer" accept="image/*" onChange={handleFileChange} />
                      <span className="text-[11px] font-black text-slate-400 group-hover:text-blue-600 uppercase">Pilih Foto Galon & Struk</span>
                    </div>
                  </div>
                </div>

                {selectedPhotos.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-4">
                    {selectedPhotos.map((photo, idx) => (
                      <div key={idx} className="relative aspect-square rounded-2xl overflow-hidden border-4 border-slate-50 group shadow-md">
                        <img src={photo} className="w-full h-full object-cover" />
                        <button 
                          onClick={() => removePhoto(idx)}
                          className="absolute top-1 right-1 bg-red-600 text-white p-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                      </div>
                    ))}
                    {isCompressing && (
                       <div className="aspect-square rounded-2xl bg-slate-100 flex items-center justify-center border-2 border-dashed border-slate-200">
                         <div className="animate-spin h-5 w-5 border-2 border-blue-600 border-t-transparent rounded-full"></div>
                       </div>
                    )}
                  </div>
                )}

                <button 
                  onClick={handleUploadProof} 
                  disabled={selectedPhotos.length === 0 || uploading || isCompressing} 
                  className="w-full bg-slate-900 hover:bg-black text-white py-6 rounded-[1.8rem] font-black text-xl transition-all shadow-2xl disabled:opacity-30 flex items-center justify-center gap-4"
                >
                  {uploading ? 'MEMPROSES...' : 'KONFIRMASI PEMBELIAN'}
                </button>
              </div>
            )}
          </div>

          <div className="bg-white rounded-[2.5rem] p-8 md:p-12 shadow-sm border border-slate-100">
            <h3 className="text-2xl font-black text-slate-900 tracking-tight mb-8">Catatan Pembelian</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {history.length === 0 ? (
                <div className="col-span-full py-16 text-center text-slate-300 font-black uppercase text-xs tracking-widest">Belum ada riwayat</div>
              ) : (
                history.map(h => (
                  <div key={h.id} className="bg-slate-50 rounded-[2rem] p-4 flex gap-4 items-center group hover:bg-white hover:shadow-xl hover:shadow-blue-900/5 transition-all">
                    <div 
                      onClick={() => openImageViewer(h.photoUrls)}
                      className="h-20 w-20 rounded-2xl overflow-hidden shrink-0 cursor-pointer relative bg-slate-200"
                    >
                      {h.photoUrls && h.photoUrls.length > 0 ? (
                        <img src={h.photoUrls?.[0]} className="w-full h-full object-cover group-hover:scale-110 transition-transform" alt="Galon" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-slate-100">
                          <svg className="w-6 h-6 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2-2v12a2 2 0 002 2z" /></svg>
                        </div>
                      )}
                      {h.photoUrls && h.photoUrls.length > 1 && (
                        <div className="absolute bottom-1 right-1 bg-black/50 text-white text-[8px] font-black px-1.5 py-0.5 rounded-md backdrop-blur-sm">
                          +{h.photoUrls.length - 1}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-black text-slate-900 truncate leading-none">{h.buyerName}</p>
                      <p className="text-[9px] text-slate-400 font-bold mt-1.5">{formatDate(h.timestamp)}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <p className="text-[10px] font-black text-blue-600 bg-blue-100 px-2 py-0.5 rounded-lg inline-block">Rp {h.cost.toLocaleString()}</p>
                        {h.isDebtPayment && <p className="text-[8px] font-black text-red-500 bg-red-50 px-2 py-0.5 rounded-lg border border-red-100 uppercase">Bayar Hutang</p>}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-8">
          <div className="bg-slate-900 rounded-[2.5rem] p-8 text-white sticky top-28 shadow-2xl">
            <h3 className="text-lg font-black mb-6 flex items-center gap-3">
              <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>
              Urutan Giliran
            </h3>
            <div className="space-y-3">
              {members.map((m, i) => {
                const isActive = i === (room?.currentTurnIndex || 0);
                return (
                  <div key={m.uid} className={`flex items-center justify-between p-4 rounded-2xl transition-all ${isActive ? 'bg-blue-600 scale-105 shadow-lg shadow-blue-500/20' : 'bg-white/5 opacity-60'}`}>
                    <div className="flex items-center gap-3">
                      <div className={`h-10 w-10 rounded-xl flex items-center justify-center font-black text-xs overflow-hidden shrink-0 border ${isActive ? 'bg-white text-blue-600 border-white' : 'bg-slate-800 text-slate-500 border-slate-700'}`}>
                        {m.photoUrl ? <img src={m.photoUrl} className="w-full h-full object-cover" /> : m.displayName?.charAt(0) || '?'}
                      </div>
                      <div className="min-w-0">
                        <p className={`text-sm font-black truncate ${isActive ? 'text-white' : 'text-slate-300'}`}>{m.displayName}</p>
                        {m.bypassDebt > 0 && <p className="text-[8px] font-black text-red-400 uppercase">Utang: {m.bypassDebt}</p>}
                      </div>
                    </div>
                    {isActive && <span className="text-[8px] font-black bg-white/20 px-2 py-1 rounded-full animate-pulse">AKTIF</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <Modal isOpen={isBypassModalOpen} onClose={() => setIsBypassModalOpen(false)} title="Alihkan Giliran">
        <div className="space-y-6">
          <p className="text-sm font-bold text-slate-500 text-center px-4">Anda akan mendapatkan hutang 1 galon untuk siklus mendatang. Pilih teman pengganti:</p>
          <div className="space-y-3 max-h-[40vh] overflow-y-auto custom-scrollbar pr-2">
            {members.filter(m => m.uid !== user.uid).map(m => (
              <button key={m.uid} onClick={() => handleBypassTurn(m.uid)} disabled={bypassing} className="w-full flex items-center justify-between p-4 rounded-2xl bg-slate-50 border border-slate-100 hover:border-blue-500 hover:bg-white transition-all group shadow-sm">
                <span className="font-black text-slate-700 group-hover:text-blue-600">{m.displayName}</span>
                <svg className="w-5 h-5 text-slate-300 group-hover:text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Image Viewer Portaled Modal */}
      <Modal 
        isOpen={viewingImages !== null} 
        onClose={() => setViewingImages(null)} 
        title="Bukti Pembelian"
        maxWidth="max-w-4xl"
      >
        {viewingImages && viewingImages.length > 0 && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="relative flex items-center justify-center group">
              <img src={viewingImages?.[activeViewIdx]} className="max-w-full max-h-[60vh] object-contain rounded-2xl shadow-xl border-4 border-slate-50" alt="Bukti" />
              
              {viewingImages.length > 1 && (
                <>
                  <button 
                    onClick={(e) => { e.stopPropagation(); setActiveViewIdx((activeViewIdx - 1 + viewingImages.length) % viewingImages.length); }}
                    className="absolute left-4 p-3 bg-white/90 backdrop-blur rounded-full text-slate-900 shadow-xl opacity-0 group-hover:opacity-100 transition-all hover:bg-blue-600 hover:text-white"
                  >
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M15 19l-7-7 7-7" /></svg>
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); setActiveViewIdx((activeViewIdx + 1) % viewingImages.length); }}
                    className="absolute right-4 p-3 bg-white/90 backdrop-blur rounded-full text-slate-900 shadow-xl opacity-0 group-hover:opacity-100 transition-all hover:bg-blue-600 hover:text-white"
                  >
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" /></svg>
                  </button>
                </>
              )}
            </div>

            {viewingImages.length > 1 && (
              <div className="flex justify-center gap-2">
                {viewingImages.map((_, i) => (
                  <button 
                    key={i} 
                    onClick={() => setActiveViewIdx(i)}
                    className={`h-2 rounded-full transition-all ${i === activeViewIdx ? 'w-8 bg-blue-600' : 'w-2 bg-slate-200 hover:bg-slate-300'}`}
                  ></button>
                ))}
              </div>
            )}
            
            <div className="text-center pt-4 border-t border-slate-50">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.4em]">Selesai Membeli &bull; {viewingImages.length} Foto</p>
              <button 
                onClick={() => setViewingImages(null)}
                className="mt-6 w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg hover:bg-black transition-all"
              >
                Tutup Galeri
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default StudentDashboard;
