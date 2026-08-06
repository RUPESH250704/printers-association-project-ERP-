import api from './api';

export const uploadService = {
    uploadFile: async (file, onUploadProgress) => {
        const formData = new FormData();
        formData.append('file', file);

        return api.post('/upload', formData, {
            headers: {
                'Content-Type': 'multipart/form-data',
            },
            onUploadProgress,
        });
    },
};
