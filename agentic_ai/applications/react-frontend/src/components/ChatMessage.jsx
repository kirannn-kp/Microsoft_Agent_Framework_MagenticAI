import React from 'react';
import { Box, Paper, Typography } from '@mui/material';
import ReactMarkdown from 'react-markdown';
import { messageColors } from '../theme/index.js';
import { resolveAgentDisplay } from '../utils/helpers.jsx';

/**
 * ChatMessage component - Displays a single chat message
 * @param {object} props
 * @param {object} props.message - Message object with role, content, agentId, and timestamp
 */
export const ChatMessage = ({ message }) => {
  const { role, content, timestamp, agentId } = message;
  
  const agentInfo = role === 'assistant' ? resolveAgentDisplay(agentId) : null;
  const backgroundColor = agentInfo ? `${agentInfo.color}12` : (messageColors[role] || messageColors.assistant);
  const roleLabel = role === 'user' ? 'You' : role === 'error' ? 'Error' : (agentInfo?.label || 'Assistant');
  const borderColor = agentInfo?.color || 'transparent';

  return (
    <Paper
      sx={{
        p: 2,
        mb: 2,
        bgcolor: backgroundColor,
        borderLeft: agentInfo ? `4px solid ${borderColor}` : 'none',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
        {agentInfo && (
          <Box
            sx={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              bgcolor: agentInfo.color,
              flexShrink: 0,
            }}
          />
        )}
        <Typography
          variant="caption"
          sx={{ color: agentInfo?.color || 'text.secondary', fontWeight: agentInfo ? 600 : 400 }}
        >
          {agentInfo?.emoji} {roleLabel}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          • {timestamp.toLocaleTimeString()}
        </Typography>
      </Box>
      <ReactMarkdown>{content}</ReactMarkdown>
    </Paper>
  );
};
