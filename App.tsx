import React, { useState, useEffect } from 'react';
import TaskList from './components/TaskList';
import TaskModal from './components/TaskModal';
import DeleteConfirmationModal from './components/DeleteConfirmationModal';
import Login from './components/Login';
import { Task, TaskPriority, TaskStatus } from './types';
import { auth, db } from './services/firebase';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, doc, setDoc, deleteDoc, onSnapshot, query, orderBy } from 'firebase/firestore';

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [isConfigured, setIsConfigured] = useState(false);

  const [tasks, setTasks] = useState<Task[]>([]);

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<Task | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);

  // Auth & Data Subscription
  useEffect(() => {
    if (!auth) {
      setIsConfigured(false);
      setLoadingAuth(false);
      // Fallback to local storage if Firebase not configured
      try {
        const storedTasks = localStorage.getItem('tasks');
        if (storedTasks) setTasks(JSON.parse(storedTasks));
      } catch (error) {
        console.error("Failed to load tasks from local storage", error);
      }
      return;
    }

    setIsConfigured(true);
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoadingAuth(false);
    });

    return () => unsubscribeAuth();
  }, []);

  // Firestore Sync
  useEffect(() => {
    if (!user || !db) return;

    const q = query(collection(db, 'users', user.uid, 'tasks'), orderBy('createdAt', 'desc'));
    const unsubscribeSnapshot = onSnapshot(q, (snapshot) => {
      const loadedTasks = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as Task));
      setTasks(loadedTasks);
    }, (error) => {
      console.error("Firestore error:", error);
      alert("データの同期に失敗しました。権限を確認してください。");
    });

    return () => unsubscribeSnapshot();
  }, [user]);

  // Local Storage Sync (Only when not using Firebase)
  useEffect(() => {
    if (isConfigured && user) return; // Don't save to local storage if using Firebase
    
    try {
      localStorage.setItem('tasks', JSON.stringify(tasks));
    } catch (error) {
      console.error("Failed to save tasks to local storage", error);
    }
  }, [tasks, isConfigured, user]);

  const handleOpenTaskModal = (task: Task | null) => {
    setTaskToEdit(task);
    setIsTaskModalOpen(true);
  };

  const handleCloseTaskModal = () => {
    setIsTaskModalOpen(false);
    setTaskToEdit(null);
  };

  const handleSaveTask = async (task: Task) => {
    if (isConfigured && user && db) {
      // Save to Firestore
      try {
        await setDoc(doc(db, 'users', user.uid, 'tasks', task.id), task);
      } catch (error) {
        console.error("Error saving task to Firestore:", error);
        alert("保存に失敗しました");
      }
    } else {
      // Save locally
      setTasks(prevTasks => {
        const existingTaskIndex = prevTasks.findIndex(t => t.id === task.id);
        if (existingTaskIndex > -1) {
          const updatedTasks = [...prevTasks];
          updatedTasks[existingTaskIndex] = task;
          return updatedTasks;
        } else {
          return [...prevTasks, task];
        }
      });
    }
    handleCloseTaskModal();
  };

  const handleOpenDeleteModal = (task: Task) => {
    setTaskToDelete(task);
    setIsDeleteModalOpen(true);
  };

  const handleCloseDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setTaskToDelete(null);
  };

  const handleConfirmDelete = async () => {
    if (taskToDelete) {
      if (isConfigured && user && db) {
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'tasks', taskToDelete.id));
        } catch (error) {
          console.error("Error deleting task:", error);
          alert("削除に失敗しました");
        }
      } else {
        setTasks(prevTasks => prevTasks.filter(task => task.id !== taskToDelete.id));
      }
      handleCloseDeleteModal();
    }
  };

  const handleExportCSV = () => {
    const headers = ['タスク名', '詳細', '優先度', '依頼者', '担当者', '進捗', '期限', '完了日'];

    const getPriorityLabel = (priority: TaskPriority) => {
      switch (priority) {
        case TaskPriority.High: return '高';
        case TaskPriority.Medium: return '中';
        case TaskPriority.Low: return '低';
        default: return priority;
      }
    };

    const getStatusLabel = (status: TaskStatus) => {
      switch (status) {
        case TaskStatus.Todo: return '未対応';
        case TaskStatus.InProgress: return '進行中';
        case TaskStatus.Done: return '完了';
        default: return status;
      }
    };

    const escapeCsvField = (field: string | undefined | null) => {
      if (field === undefined || field === null) return '';
      const stringField = String(field);
      if (stringField.includes('"') || stringField.includes(',') || stringField.includes('\n')) {
        return `"${stringField.replace(/"/g, '""')}"`;
      }
      return stringField;
    };

    const csvContent = [
      headers.join(','),
      ...tasks.map(task => [
        escapeCsvField(task.title),
        escapeCsvField(task.description),
        escapeCsvField(getPriorityLabel(task.priority)),
        escapeCsvField(task.requester),
        escapeCsvField(task.assignee),
        escapeCsvField(getStatusLabel(task.status)),
        escapeCsvField(task.dueDate),
        escapeCsvField(task.completedDate)
      ].join(','))
    ].join('\n');

    const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `tasks_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleLogout = () => {
    if (auth) {
      signOut(auth);
    }
  };

  if (loadingAuth) {
    return <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900">読み込み中...</div>;
  }

  if (isConfigured && !user) {
    return <Login />;
  }

  return (
    <div className="bg-gray-100 dark:bg-gray-900 min-h-screen font-sans text-gray-800 dark:text-gray-200">
      <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8">
          <div className="mb-4 sm:mb-0">
            <h1 className="text-4xl font-extrabold text-gray-900 dark:text-white tracking-tight">
              タスク管理
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <p className="text-gray-500 dark:text-gray-400">
                Gemini AI搭載のスマートタスクマネージャー
              </p>
              {!isConfigured && (
                <span className="px-2 py-0.5 bg-yellow-100 text-yellow-800 text-xs rounded-full">ローカルモード</span>
              )}
              {isConfigured && user && (
                <div className="flex items-center gap-2 ml-2">
                   <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-200 dark:bg-gray-800 px-2 py-1 rounded-full">
                     {user.email}
                   </span>
                   <button onClick={handleLogout} className="text-xs text-blue-600 hover:underline">ログアウト</button>
                </div>
              )}
            </div>
          </div>
          <div className="flex gap-3 w-full sm:w-auto">
            <button
              onClick={handleExportCSV}
              className="px-4 py-3 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-gray-600 rounded-lg font-medium hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 transition-all shadow-sm flex items-center justify-center gap-2 flex-1 sm:flex-none"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              CSV出力
            </button>
            <button
              onClick={() => handleOpenTaskModal(null)}
              className="px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 dark:focus:ring-offset-gray-900 transition-all shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 flex items-center justify-center gap-2 flex-1 sm:flex-none"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clipRule="evenodd" />
              </svg>
              新規タスクを追加
            </button>
          </div>
        </header>

        <TaskList
          tasks={tasks}
          onEdit={handleOpenTaskModal}
          onDelete={handleOpenDeleteModal}
        />
      </main>

      <TaskModal
        isOpen={isTaskModalOpen}
        onClose={handleCloseTaskModal}
        onSave={handleSaveTask}
        taskToEdit={taskToEdit}
      />

      {taskToDelete && (
        <DeleteConfirmationModal
          isOpen={isDeleteModalOpen}
          onClose={handleCloseDeleteModal}
          onConfirm={handleConfirmDelete}
          taskTitle={taskToDelete.title}
        />
      )}
    </div>
  );
};

export default App;