export const uploadService = {
    handleUpload: async (file) => {
        return {
            fileName: file.name,
            url: `/uploads/${file.name}`,
        };
    },
};
