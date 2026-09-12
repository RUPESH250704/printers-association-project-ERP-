import api from './api';

export const uploadService = {
    uploadFile: async (file, onUploadProgress) => {
        const formData = new FormData();
        formData.append('image', file);

        return api.post('/upload/image', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
            onUploadProgress,
        });
    },

    deleteImage: async (key) => {
        return api.delete(`/upload/image/${key}`);
    },
};
