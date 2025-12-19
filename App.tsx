
import React, { useState, useEffect } from 'react';
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, onMessageListener } from './firebase';
import { UserProfile } from './types';
import { ToastProvider } from './context/ToastContext';

import Login from './pages/Login';
import Register from './pages/Register';
import AdminDashboard from './pages/AdminDashboard';
import StudentDashboard from './pages/StudentDashboard';
import Profile from './pages/Profile';
import Layout from './components/Layout';

const App: React.FC = () => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user && user.role === 'student') {
      const now = new Date();
      const currentMonthKey = `${now.getFullYear()}-${now.getMonth() + 1}`;
      
      if (user.lastQuotaReset !== currentMonthKey) {
        const resetQuota = async () => {
          const userRef = doc(db, 'users', user.uid);
          const updatedData = {
            bypassQuota: user.maxBypassQuota || 3,
            lastQuotaReset: currentMonthKey
          };
          await updateDoc(userRef, updatedData);
          setUser(prev => prev ? { ...prev, ...updatedData } : null);
        };
        resetQuota();
      }
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      onMessageListener().then((payload: any) => {
        if (payload?.notification) {
          alert(`${payload.notification.title}\n${payload.notification.body}`);
        }
      }).catch(err => console.log('Notification listener error: ', err));
    }
  }, [user]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (authUser) => {
      if (authUser) {
        try {
          const userDocRef = doc(db, 'users', authUser.uid);
          const userDoc = await getDoc(userDocRef);
          
          if (userDoc.exists()) {
            setUser({ ...userDoc.data(), uid: authUser.uid } as UserProfile);
          } else {
            const isDefaultAdmin = authUser.email === 'admin@aqua.com';
            const newUser: UserProfile = {
              uid: authUser.uid,
              email: authUser.email || '',
              displayName: isDefaultAdmin ? 'Super Admin' : (authUser.displayName || 'New User'),
              role: isDefaultAdmin ? 'admin' : 'student',
              roomId: null,
              turnOrder: 0,
              bypassQuota: 3,
              maxBypassQuota: 3,
              skipCredits: 0,
              bypassDebt: 0,
              lastQuotaReset: `${new Date().getFullYear()}-${new Date().getMonth() + 1}`
            };
            await setDoc(userDocRef, newUser);
            setUser(newUser);
          }
        } catch (error) {
          console.error("Error fetching user profile:", error);
        }
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-12 w-12 border-t-4 border-blue-600 border-solid"></div>
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Memuat Profil...</p>
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      <Router>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
          <Route path="/register" element={user ? <Navigate to="/" replace /> : <Register />} />
          <Route 
            path="/" 
            element={
              user ? (
                <Layout user={user}>
                  {user.role === 'admin' ? <AdminDashboard /> : <StudentDashboard user={user} />}
                </Layout>
              ) : <Navigate to="/login" replace />
            } 
          />
          <Route 
            path="/profile" 
            element={
              user ? <Layout user={user}><Profile user={user} onUpdate={(updated) => setUser(updated)} /></Layout> : <Navigate to="/login" replace />
            } 
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </ToastProvider>
  );
};

export default App;
