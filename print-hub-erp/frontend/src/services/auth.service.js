import api, { session } from './api';

export const authService = {
    login: session.login,
    logout: session.logout,
    changePassword: session.changePassword,
    getCurrentUser: () => session.getSnapshot().user,
    createUser: values => api.post('/auth/users', values),
};
