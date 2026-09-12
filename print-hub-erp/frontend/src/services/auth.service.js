import api from './api';

export const authService = {
    login: async (credentials) => {
        const data = await api.post('/auth/login', credentials);
        if (data.token) {
            localStorage.setItem('token', data.token);
            localStorage.setItem('user', JSON.stringify(data.user));
        }
        return data;
    },

    logout: () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
    },

    getCurrentUser: () => {
        const user = localStorage.getItem('user');
        return user ? JSON.parse(user) : null;
    },

    isAuthenticated: () => {
        return !!localStorage.getItem('token');
    },

    changePassword: async ({ currentPassword, newPassword }) => {
        return api.put('/auth/change-password', { currentPassword, newPassword });
    },

    createUser: async ({ email, password, name, role }) => {
        return api.post('/auth/users', { email, password, name, role });
    },
};
