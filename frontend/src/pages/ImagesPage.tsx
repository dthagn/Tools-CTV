import React, { useEffect, useRef, useState } from 'react';
import {
  FolderPlus,
  Upload,
  Trash2,
  Edit3,
  ArrowUp,
  ArrowDown,
  FolderOpen,
  Eye,
  X,
  Check,
  ExternalLink,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type { ImageFolder, RoomImage } from '../types';

export const ImagesPage: React.FC = () => {
  const [folders, setFolders] = useState<ImageFolder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string>('');
  const [images, setImages] = useState<RoomImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // New folder form
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newDesc, setNewDesc] = useState('');

  // Edit image name
  const [editingImageId, setEditingImageId] = useState<string | null>(null);
  const [editingImageName, setEditingImageName] = useState('');

  // Preview lightbox
  const [previewImage, setPreviewImage] = useState<RoomImage | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFolders = async (selectId?: string) => {
    try {
      const res = await apiRequest<{ folders: ImageFolder[] }>('/api/images/folders');
      setFolders(res.folders);
      const target = selectId || activeFolderId || res.folders[0]?.id || '';
      if (target && res.folders.some((f) => f.id === target)) {
        setActiveFolderId(target);
      } else if (res.folders.length > 0) {
        setActiveFolderId(res.folders[0].id);
      } else {
        setActiveFolderId('');
        setImages([]);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  const loadImages = async (folderId: string) => {
    if (!folderId) {
      setImages([]);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ images: RoomImage[] }>(`/api/images/folders/${folderId}/images`);
      setImages(res.images);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFolders();
  }, []);

  useEffect(() => {
    if (activeFolderId) loadImages(activeFolderId);
  }, [activeFolderId]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!newName.trim()) return;
    try {
      const res = await apiRequest<{ folder: ImageFolder }>('/api/images/folders', {
        method: 'POST',
        body: JSON.stringify({ name: newName, room_code: newCode, description: newDesc }),
      });
      setNewName('');
      setNewCode('');
      setNewDesc('');
      setMessage(`Đã tạo thư mục "${res.folder.name}"`);
      await loadFolders(res.folder.id);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleDeleteFolder = async (folder: ImageFolder) => {
    if (!window.confirm(`Xóa thư mục "${folder.name}" và toàn bộ ảnh bên trong?`)) return;
    setError('');
    try {
      await apiRequest(`/api/images/folders/${folder.id}`, { method: 'DELETE' });
      setMessage(`Đã xóa thư mục "${folder.name}"`);
      await loadFolders();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !activeFolderId) return;
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const form = new FormData();
      Array.from(files).forEach((file) => form.append('images', file));
      const res = await apiRequest<{ images: RoomImage[] }>(`/api/images/folders/${activeFolderId}/upload`, {
        method: 'POST',
        body: form,
      });
      setMessage(`Đã tải lên ${res.images.length} ảnh thành công.`);
      await loadImages(activeFolderId);
      await loadFolders(activeFolderId);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRenameImage = async (imgId: string) => {
    if (!editingImageName.trim()) return;
    try {
      await apiRequest(`/api/images/${imgId}`, {
        method: 'PATCH',
        body: JSON.stringify({ display_name: editingImageName }),
      });
      setEditingImageId(null);
      await loadImages(activeFolderId);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleDeleteImage = async (img: RoomImage) => {
    if (!window.confirm(`Xóa ảnh "${img.display_name}"?`)) return;
    try {
      await apiRequest(`/api/images/${img.id}`, { method: 'DELETE' });
      await loadImages(activeFolderId);
      await loadFolders(activeFolderId);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= images.length) return;
    const next = [...images];
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    setImages(next);
    try {
      await apiRequest(`/api/images/folders/${activeFolderId}/reorder`, {
        method: 'PUT',
        body: JSON.stringify({ imageIds: next.map((i) => i.id) }),
      });
    } catch (e: any) {
      setError(e.message);
      loadImages(activeFolderId);
    }
  };

  const handleOpenLocalFolder = async () => {
    if (!activeFolderId) return;
    try {
      await apiRequest(`/api/images/folders/${activeFolderId}/open-local`, { method: 'POST' });
      setMessage('Đã mở thư mục ảnh trên máy tính (Windows Explorer).');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const activeFolder = folders.find((f) => f.id === activeFolderId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quản lý hình ảnh phòng trọ</h1>
        <p className="text-sm text-slate-500 mt-1">
          Tạo thư mục riêng cho từng phòng, tải nhiều ảnh (JPG, PNG, WEBP), sắp xếp thứ tự và tái sử dụng khi đăng tin.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {message && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{message}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Folders */}
        <div className="lg:col-span-4 space-y-4">
          <form onSubmit={handleCreateFolder} className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-blue-600" /> Tạo thư mục phòng mới
            </div>
            <input
              type="text"
              placeholder="Tên phòng / tòa nhà (VD: Studio 35m2 Quận 7)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Mã phòng (VD: P302)"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Ghi chú ngắn"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              + Tạo thư mục
            </button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
              Danh sách thư mục ({folders.length})
            </div>
            <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
              {folders.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">Chưa có thư mục ảnh nào.</div>
              ) : (
                folders.map((folder) => (
                  <div
                    key={folder.id}
                    onClick={() => setActiveFolderId(folder.id)}
                    className={`p-3.5 flex items-center justify-between gap-3 cursor-pointer transition ${
                      activeFolderId === folder.id ? 'bg-blue-50 border-l-4 border-l-blue-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {folder.cover_url ? (
                        <img src={folder.cover_url} alt="" className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0" />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                          <FolderOpen className="w-5 h-5 text-slate-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-sm text-slate-900 truncate">{folder.name}</div>
                        <div className="text-xs text-slate-500">
                          {folder.room_code ? `${folder.room_code} • ` : ''}
                          {folder.image_count} ảnh
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFolder(folder);
                      }}
                      title="Xóa thư mục"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Images in selected folder */}
        <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          {!activeFolder ? (
            <div className="py-16 text-center text-slate-500 text-sm">
              Hãy tạo hoặc chọn một thư mục phòng bên trái để tải ảnh lên.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{activeFolder.name}</h2>
                  <p className="text-xs text-slate-500">
                    {activeFolder.room_code ? `Mã phòng: ${activeFolder.room_code} • ` : ''}
                    {images.length} ảnh đã lưu
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleOpenLocalFolder}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Mở thư mục trên máy
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    {uploading ? 'Đang tải ảnh...' : 'Upload nhiều ảnh'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) => handleUploadFiles(e.target.files)}
                    className="hidden"
                  />
                </div>
              </div>

              {loading ? (
                <div className="py-12 text-center text-slate-500 text-sm">Đang tải ảnh...</div>
              ) : images.length === 0 ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-300 rounded-xl p-12 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/40 transition"
                >
                  <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <div className="text-sm font-medium text-slate-700">Nhấn để chọn nhiều ảnh phòng trọ</div>
                  <div className="text-xs text-slate-500 mt-1">Hỗ trợ JPG, JPEG, PNG, WEBP (tối đa 30 ảnh/lần)</div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {images.map((img, idx) => (
                    <div key={img.id} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 flex flex-col">
                      <div className="relative aspect-4/3 bg-slate-200 group">
                        <img src={img.url} alt={img.display_name} className="w-full h-full object-cover" />
                        <span className="absolute top-2 left-2 bg-black/60 text-white text-xs px-2 py-0.5 rounded">
                          #{idx + 1}
                        </span>
                        <button
                          onClick={() => setPreviewImage(img)}
                          className="absolute inset-0 bg-black/0 group-hover:bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer"
                        >
                          <span className="bg-white text-slate-900 p-2 rounded-full shadow">
                            <Eye className="w-4 h-4" />
                          </span>
                        </button>
                      </div>

                      <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                        {editingImageId === img.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={editingImageName}
                              onChange={(e) => setEditingImageName(e.target.value)}
                              className="w-full px-2 py-1 text-xs border border-blue-400 rounded"
                              autoFocus
                            />
                            <button
                              onClick={() => handleRenameImage(img.id)}
                              className="p-1 bg-blue-600 text-white rounded cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-xs font-medium text-slate-800 truncate" title={img.display_name}>
                            {img.display_name}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleMove(idx, -1)}
                              disabled={idx === 0}
                              title="Chuyển lên trước"
                              className="p-1 text-slate-600 hover:bg-slate-200 rounded disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleMove(idx, 1)}
                              disabled={idx === images.length - 1}
                              title="Chuyển xuống sau"
                              className="p-1 text-slate-600 hover:bg-slate-200 rounded disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                setEditingImageId(img.id);
                                setEditingImageName(img.display_name);
                              }}
                              title="Đổi tên"
                              className="p-1 text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteImage(img)}
                              title="Xóa ảnh"
                              className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Preview Lightbox */}
      {previewImage && (
        <div
          className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div className="max-w-4xl max-h-[90vh] relative" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setPreviewImage(null)}
              className="absolute -top-10 right-0 text-white hover:text-slate-300 cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <img src={previewImage.url} alt={previewImage.display_name} className="max-h-[85vh] rounded-lg object-contain" />
            <div className="text-center text-white text-sm mt-2">{previewImage.display_name}</div>
          </div>
        </div>
      )}
    </div>
  );
};
