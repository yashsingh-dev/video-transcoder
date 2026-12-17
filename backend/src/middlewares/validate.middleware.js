import ApiError from '../utils/ApiError.js';

export const validate = (schema, source = 'body') => (req, res, next) => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
        const message = result.error.issues?.[0]?.message || 'Invalid input data.';
        return next(new ApiError(400, message));
    }

    if (source === 'query') {
        req.validatedQuery = result.data;
    } else {
        req[source] = result.data;
    }
    next();
};

export default validate;
