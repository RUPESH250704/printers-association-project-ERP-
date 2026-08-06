import { reportService } from '../services/report.service.js';

export const reportController = {
    getSummary: async (req, res, next) => {
        try {
            const report = await reportService.getSalesSummary();
            res.json(report);
        } catch (error) {
            next(error);
        }
    },
};
